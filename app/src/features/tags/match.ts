// Whether a note passes a view's filters. The core tests the same
// (`tag_query.rs`), and `fixtures/tables/view-cases.json` holds both to one
// answer, so what an agent is told is what a person sees.

import { dayFrom, dayOf, isDay } from "../../lib/dates";
import { daySpan, dayWordOf, inSpan, type DaySpan, type DayWord } from "../../lib/day-words";
import { isDoneIn } from "../../lib/done";
import type { NoteMeta, PropDef, ViewFilter } from "../../lib/vault/types";
import { usePrefs } from "../workspace/prefs";
import { NO_TITLES, shownValue, type Titles } from "./titles";
import { isEmpty, numberOf, textOf, truthy, valueOf } from "./values";

function same(value: unknown, wanted: unknown, def: PropDef | undefined): boolean {
  if (def?.type === "checkbox") return truthy(value) === truthy(wanted);
  if (Array.isArray(value)) return value.some((v) => same(v, wanted, undefined));
  // Two numbers are the same number however they are written: 5 and "5.0".
  if (typeof value === "number" || def?.type === "number") {
    const [have, want] = [numberOf(value), numberOf(wanted)];
    if (have !== null && want !== null) return have === want;
  }
  return !isEmpty(value) && textOf(value) === textOf(wanted);
}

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

export const viewNow = (): ViewNow => ({ today: dayFrom(0), weekStart: usePrefs.getState().weekStart });

/** Whether `key` holds days, by its type or because a note has it anyway. A
 * property the database does not describe counts when its value is a day. */
function holdsDays(value: unknown, def: PropDef | undefined, key: string): boolean {
  if (def?.type === "date") return true;
  if (def && def.type !== "formula") return false;
  return key === "created" || key === "updated" || key === "modified" || (typeof value === "string" && dayOf(value) !== null);
}

interface Wanted {
  word: DayWord | null;
  span: DaySpan;
}

/** The days a filter asks for, worked out once for all the notes it tests; null when it asks for none. */
const wantedDays = new WeakMap<ViewFilter, { at: string; days: Wanted | null }>();

function daysAsked(filter: ViewFilter, now: () => ViewNow): Wanted | null {
  const { today, weekStart } = now();
  const text = typeof filter.value === "string" ? filter.value.trim() : "";
  const at = `${text}|${today}|${weekStart}`;
  const known = wantedDays.get(filter);
  if (known?.at === at) return known.days;
  const word = dayWordOf(text);
  const days = word ? { word, span: daySpan(word, today, weekStart) } : isDay(text) ? { word, span: { from: text, to: text } } : null;
  wantedDays.set(filter, { at, days });
  return days;
}

/** `is`, `before` and `after` for a value that is a day, counting whole days;
 * the filter's own value is a day or a word that moves with today. Null when
 * the filter is not about days. The core tests the same (`tag_query.rs`). */
function dayTest(note: NoteMeta, op: "is" | "before" | "after", value: unknown, filter: ViewFilter, now: () => ViewNow): boolean | null {
  const asked = daysAsked(filter, now);
  if (!asked) return null;
  const day = dayOf(value);
  if (day === null) return false;
  const { word, span } = asked;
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

/** Whether a note passes one filter; `titles` lets a relation be named by the title of its note. */
export function passes(note: NoteMeta, filter: ViewFilter, def: PropDef | undefined, now: () => ViewNow = viewNow, titles: Titles = NO_TITLES): boolean {
  const value = valueOf(note, filter.key);
  switch (filter.op) {
    case "empty":
      return isEmpty(value) || (def?.type === "checkbox" && !truthy(value));
    case "not_empty":
      return !(isEmpty(value) || (def?.type === "checkbox" && !truthy(value)));
    case "is":
    case "is_not": {
      const onDays = holdsDays(value, def, filter.key) ? dayTest(note, "is", value, filter, now) : null;
      return (onDays ?? (same(value, filter.value, def) || same(shownValue(value, def, titles), filter.value, undefined))) === (filter.op === "is");
    }
    case "contains":
      return textOf(shownValue(value, def, titles)).includes(textOf(filter.value));
    case "before":
    case "after":
      return dayTest(note, filter.op, value, filter, now) ?? besideDay(value, filter.value, filter.op);
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return atNumber(value, filter);
    default:
      return true;
  }
}

