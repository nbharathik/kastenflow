// What a chart view draws: its pages gathered by a property (dates by day,
// week, month, quarter or year with the empty ones between), each group
// counted or its numbers taken together, and told apart by a second property.
// Pure, unit tested.

import { addDays, dateOf, dayOf, isoDay, startOfWeek, stampDay } from "../../../../lib/dates";
import type { ChartInterval, ChartKind, ChartMeasure, NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { MOST_SERIES, type Drawing, type Series } from "../../../widgets/data/chart";
import { numberIn, taken, type Take } from "../../../widgets/data/numbers";
import { BUILT_IN, keyLabel, spans, valueOf } from "../../model";

export const KIND_WORDS: Record<ChartKind, string> = { column: "Columns", bar: "Bars", line: "Line", area: "Area", pie: "Pie", ring: "Ring", number: "Number" };
export const INTERVAL_WORDS: Record<ChartInterval, string> = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year" };
export const MEASURE_WORDS: Record<Exclude<ChartMeasure, "count">, string> = { sum: "Sum", average: "Average", min: "Smallest", max: "Largest" };

const TAKES: Record<ChartMeasure, Take> = { count: "count", sum: "sum", average: "average", min: "smallest", max: "largest" };

/** More groups than this are gathered in "Other"; a pie holds as many as can be told apart. */
export const MOST_GROUPS = 30;
/** More days, weeks or months than this are not drawn; the latest are. */
export const MOST_TIMES = 370;

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const lower = (s: string) => s.toLowerCase();

export interface ChartSettings {
  kind: ChartKind;
  groupBy: string | null;
  interval: ChartInterval;
  measure: ChartMeasure;
  value: string | null;
  colorBy: string | null;
  hideEmpty: boolean;
  largestFirst: boolean;
}

/** The view's settings with what is not said filled in, and what the database no longer has left out. */
export function settingsOf(view: TagView, schema: TagSchema | null): ChartSettings {
  const offered = groupable(view, schema);
  const known = (key: string | undefined) => (key && offered.some((f) => f.key === key) ? key : null);
  const kind = view.chart ?? "column";
  const value = numeric(schema).some((f) => f.key === view.value) ? view.value! : null;
  const groupBy = kind === "number" ? null : known(view.group_by);
  const colorBy = kind === "number" || kind === "pie" || kind === "ring" || view.color_by === groupBy ? null : known(view.color_by);
  return { kind, groupBy, interval: view.interval ?? "month", measure: value ? (view.measure ?? "count") : "count", value, colorBy, hideEmpty: view.hide_empty === true, largestFirst: view.largest_first === true };
}

interface Field {
  key: string;
  label: string;
  type: string;
  options: readonly string[];
}

/** What a chart can group and colour by: every property, and when a page was made or changed. */
export function groupable(view: TagView, schema: TagSchema | null): Field[] {
  const own = (schema?.properties ?? []).map((p) => ({ key: p.key, label: p.key, type: p.type, options: p.options }));
  const has = new Set(own.map((f) => f.key));
  const built = [
    { key: "created", label: BUILT_IN.created!, type: "date", options: [] },
    { key: "updated", label: BUILT_IN.updated!, type: "date", options: [] },
    ...(spans(view) ? ["project", "type", "tags"].map((key) => ({ key, label: keyLabel(view, key), type: "text", options: [] })) : []),
  ];
  return [...own, ...built.filter((f) => !has.has(f.key))];
}

/** The properties a sum or an average can be taken of. */
export const numeric = (schema: TagSchema | null): { key: string }[] => (schema?.properties ?? []).filter((p) => p.type === "number" || p.type === "formula");

export interface Spot {
  /** The group's value; null for pages without one, and for "Other". */
  id: string | null;
  label: string;
  title: string;
  notes: readonly NoteMeta[];
}

export interface ChartData {
  settings: ChartSettings;
  drawing: Drawing;
  /** The pages of each place, in the drawing's order. */
  spots: readonly Spot[];
  /** One number for everything; null when no page has one. */
  whole: number | null;
  /** What the numbers are, in words: "Pages", "Sum of price". */
  what: string;
  /** Why nothing can be drawn. */
  problem: string | null;
}

export interface ChartAt {
  weekStart: number;
  /** The title of the page a relation names. */
  titleOf?(id: string): string;
}

/** What `measure` makes of these pages. */
export function measured(notes: readonly NoteMeta[], { measure, value }: Pick<ChartSettings, "measure" | "value">): number | null {
  if (measure === "count" || value === null) return notes.length;
  const numbers = notes.map((n) => numberIn(valueOf(n, value))).filter((n): n is number => n !== null);
  // The sum of no number at all is not nothing, it is not known.
  return numbers.length === 0 ? null : taken(TAKES[measure], notes.length, numbers);
}

export const whatOf = ({ measure, value }: Pick<ChartSettings, "measure" | "value">): string => (measure === "count" || value === null ? "Pages" : `${MEASURE_WORDS[measure]} of ${value}`);

const words = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(words);
  if (value === null || value === undefined) return [];
  if (typeof value === "object") return [];
  const text = String(value).trim();
  return text ? [text] : [];
};

const start = (unit: ChartInterval, day: string, weekStart: number): string => {
  if (unit === "day") return day;
  if (unit === "week") return isoDay(startOfWeek(dateOf(day), weekStart));
  if (unit === "year") return `${day.slice(0, 4)}-01-01`;
  const month = Number(day.slice(5, 7));
  return `${day.slice(0, 5)}${String(unit === "month" ? month : month - ((month - 1) % 3)).padStart(2, "0")}-01`;
};
const DAYS: Record<ChartInterval, number> = { day: 1, week: 7, month: 31, quarter: 92, year: 366 };
/** The next stretch begins here: far enough on to be in it, then back to its first day. */
const next = (unit: ChartInterval, day: string, weekStart: number): string => (unit === "day" ? addDays(day, 1) : start(unit, addDays(day, DAYS[unit]), weekStart));

const MONTH = new Intl.DateTimeFormat(undefined, { month: "short" });
const LONG_MONTH = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/** What a stretch of time is called: short under its mark, and in full. The year stands where it begins. */
function timeWords(unit: ChartInterval, day: string, first: boolean): { label: string; title: string } {
  const date = dateOf(day);
  const year = day.slice(0, 4);
  if (unit === "year") return { label: year, title: year };
  if (unit === "quarter") {
    const q = `Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
    return { label: first || q === "Q1" ? `${q} ${year}` : q, title: `${q} ${year}` };
  }
  if (unit === "month") return { label: first || day.slice(5, 7) === "01" ? `${MONTH.format(date)} ${year}` : MONTH.format(date), title: LONG_MONTH.format(date) };
  return { label: DAY.format(date), title: unit === "week" ? `Week of ${stampDay(day)}` : stampDay(day) };
}

/** The ids a note has of a field, each once, without regard to case; none for no value. */
function idsOf(note: NoteMeta, field: Field, time: ChartInterval | null, weekStart: number): string[] {
  const raw = valueOf(note, field.key);
  if (time) {
    const day = dayOf(Array.isArray(raw) ? raw[0] : raw);
    return day ? [start(time, day, weekStart)] : [];
  }
  if (field.type === "checkbox") return [raw === true || raw === "true" ? "true" : "false"];
  const out = new Map<string, string>();
  for (const word of words(raw)) out.set(lower(word), field.options.find((o) => lower(o) === lower(word)) ?? word);
  return [...out.values()];
}

/** Notes by the value they have, those that differ only in case together. */
function gather(notes: readonly NoteMeta[], ids: (note: NoteMeta) => string[]) {
  const held = new Map<string, { id: string; notes: NoteMeta[] }>();
  const none: NoteMeta[] = [];
  let several = false;
  for (const note of notes) {
    const mine = ids(note);
    if (mine.length === 0) none.push(note);
    if (mine.length > 1) several = true;
    for (const id of mine) {
      const group = held.get(lower(id));
      if (group) group.notes.push(note);
      else held.set(lower(id), { id, notes: [note] });
    }
  }
  return { held, none, several };
}

/** Whether a field's values are days: a date, or a calculated property that gives only days. */
function isTime(field: Field, notes: readonly NoteMeta[]): boolean {
  if (field.type === "date") return true;
  if (field.type !== "formula") return false;
  const values = notes.map((n) => valueOf(n, field.key)).filter((v) => v !== null && v !== undefined && v !== "");
  return values.length > 0 && values.every((v) => typeof v === "string" && dayOf(v) !== null);
}

const unique = (notes: readonly NoteMeta[]) => [...new Set(notes)];

export function chartOf(notes: readonly NoteMeta[], view: TagView, schema: TagSchema | null, { weekStart, titleOf }: ChartAt): ChartData {
  const settings = settingsOf(view, schema);
  const fields = groupable(view, schema);
  const what = whatOf(settings);
  const whole = measured(notes, settings);
  const empty = (problem: string | null): ChartData => ({ settings, drawing: { labels: [], series: [], time: false, note: null }, spots: [], whole, what, problem });
  if (settings.kind === "number") return empty(notes.length === 0 ? "No pages yet" : whole === null ? `No page here has a number in “${settings.value}”` : null);
  const field = fields.find((f) => f.key === settings.groupBy);
  if (!field) return empty("Choose what to group the pages by");
  if (notes.length === 0) return empty("No pages to draw");

  const name = (f: Field, id: string): string => (f.type === "checkbox" ? (id === "true" ? "Checked" : "Not checked") : f.type === "relation" ? (titleOf?.(id) ?? id) : id);
  const time = isTime(field, notes) ? settings.interval : null;
  const { held, none, several } = gather(notes, (note) => idsOf(note, field, time, weekStart));
  const says: string[] = [];
  let spots: Spot[];
  if (time) {
    const days = [...held.keys()].sort();
    const last = days.at(-1);
    spots = [];
    if (last !== undefined) {
      let day = days[0]!;
      // One day written a thousand years off must not make a thousand years of days.
      const reach = start(time, addDays(last, -DAYS[time] * (MOST_TIMES - 1)), weekStart);
      if (day < reach) {
        day = reach;
        says.push("Only the latest are shown");
      }
      for (; day <= last; day = next(time, day, weekStart)) {
        const mine = held.get(day)?.notes ?? [];
        if (mine.length > 0 || !settings.hideEmpty) spots.push({ id: day, ...timeWords(time, day, spots.length === 0), notes: mine });
      }
    }
    if (none.length > 0) says.push(`${none.length.toLocaleString()} without a date`);
  } else {
    // The choices a property offers are all there, in its order; then what else is found.
    const listed = field.options.map((id) => ({ id, notes: held.get(lower(id))?.notes ?? [] }));
    const others = [...held.values()].filter((g) => !field.options.some((o) => lower(o) === lower(g.id)));
    others.sort((a, b) => (field.type === "checkbox" ? (a.id === "true" ? -1 : 1) : collator.compare(name(field, a.id), name(field, b.id))));
    spots = [...listed, ...others].filter((g) => g.notes.length > 0 || !settings.hideEmpty).map((g) => ({ id: g.id, label: name(field, g.id), title: name(field, g.id), notes: g.notes }));
    if (none.length > 0) spots.push({ id: null, label: `No ${field.label.toLowerCase()}`, title: `No ${field.label.toLowerCase()}`, notes: none });
    if (several) says.push(`A page with several ${field.label.toLowerCase()} counts in each`);
  }
  const pie = settings.kind === "pie" || settings.kind === "ring";
  const size = (spot: Spot) => measured(spot.notes, settings) ?? -Infinity;
  if (settings.largestFirst && !time) spots = spots.map((spot) => ({ spot, n: size(spot) })).sort((a, b) => b.n - a.n).map(({ spot }) => spot);
  const most = pie ? MOST_SERIES : time ? Infinity : MOST_GROUPS;
  if (pie) spots = spots.filter((spot) => spot.notes.length > 0);
  if (spots.length > most) {
    // The largest stay, where they stood; the rest are one.
    const kept = new Set(spots.map((spot) => ({ spot, n: size(spot) })).sort((a, b) => b.n - a.n).slice(0, most - 1).map(({ spot }) => spot));
    const rest = spots.filter((spot) => !kept.has(spot));
    spots = [...spots.filter((spot) => kept.has(spot)), { id: null, label: "Other", title: `${rest.length} others`, notes: unique(rest.flatMap((spot) => spot.notes)) }];
  }
  if (spots.length === 0) return empty(`No page here has a ${field.label.toLowerCase()}`);

  const colour = fields.find((f) => f.key === settings.colorBy);
  const series = colour ? seriesOf(notes, spots, colour, name, settings, weekStart) : [{ name: what, values: spots.map((spot) => (time && spot.notes.length === 0 && settings.measure !== "count" && settings.measure !== "sum" ? null : valueAt(spot.notes, settings))) }];
  if (series.every((s) => s.values.every((v) => v === null))) return empty(`No page here has a number in “${settings.value}”`);
  return { settings, drawing: { labels: spots.map((spot) => ({ short: spot.label, full: spot.title })), series, time: time !== null, note: says.join(". ") || null }, spots, whole, what, problem: null };
}

/** A group's number. With no page in it, a count and a sum are nothing and the others are not known. */
const valueAt = (notes: readonly NoteMeta[], settings: ChartSettings): number | null => (notes.length === 0 ? (settings.measure === "count" || settings.measure === "sum" ? 0 : null) : measured(notes, settings));

/** One series for each value of the second property. A choice keeps its colour whatever the filters leave: it is its place among the options. */
function seriesOf(notes: readonly NoteMeta[], spots: readonly Spot[], field: Field, name: (f: Field, id: string) => string, settings: ChartSettings, weekStart: number): Series[] {
  const time = isTime(field, notes) ? "year" : null;
  const ids = (note: NoteMeta) => idsOf(note, field, time, weekStart);
  const { held, none } = gather(notes, ids);
  const place = (id: string) => field.options.findIndex((o) => lower(o) === lower(id));
  const found = [...held.values()].sort((a, b) => {
    const [x, y] = [place(a.id), place(b.id)];
    return (x < 0 ? field.options.length : x) - (y < 0 ? field.options.length : y) || collator.compare(name(field, a.id), name(field, b.id));
  });
  // The last colour is kept for the pages without a value, or for the rest.
  const room = MOST_SERIES - 1;
  const many = found.length > (none.length > 0 ? room : MOST_SERIES);
  const kept = many ? new Set([...found].sort((a, b) => b.notes.length - a.notes.length).slice(0, room)) : new Set(found);
  const own = field.options.length > 0 && field.options.length <= room && found.every((g) => place(g.id) >= 0);
  const line = (label: string, has: (note: NoteMeta) => boolean, slot: number): Series => ({ name: label, slot, values: spots.map((spot) => valueAt(spot.notes.filter(has), settings)) });
  const shown = found.filter((g) => kept.has(g)).map((g, i) => {
    const mine = new Set(g.notes);
    return line(name(field, time ? g.id.slice(0, 4) : g.id), (note) => mine.has(note), own ? place(g.id) : i);
  });
  const rest = found.filter((g) => !kept.has(g)).flatMap((g) => g.notes);
  const left = new Set([...rest, ...none]);
  if (left.size > 0) shown.push(line(rest.length > 0 ? "Other" : `No ${field.label.toLowerCase()}`, (note) => left.has(note), room));
  return shown;
}

/** The chart's numbers as a table of words: what a slide's chart is made from, and what is copied. */
export function numbersOf({ settings, drawing, spots, whole, what }: ChartData): { columns: string[]; rows: string[][] } {
  if (settings.kind === "number") return { columns: ["", what], rows: [["All", whole === null ? "" : String(whole)]] };
  return {
    columns: [settings.groupBy ?? "", ...drawing.series.map((s) => s.name)],
    rows: spots.map((spot, i) => [spot.title, ...drawing.series.map((s) => (s.values[i] === null || s.values[i] === undefined ? "" : String(s.values[i])))]),
  };
}

