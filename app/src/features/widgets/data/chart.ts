// What a chart draws, worked out before anything is drawn: its names, its
// series, and the steps of its axis. Pure.

import type { Grouped } from "./groups";
import { numberIn } from "./numbers";
import type { Rows } from "./table-rows";

/** More series than this cannot be told apart. */
export const MOST_SERIES = 6;

export interface Series {
  name: string;
  values: readonly (number | null)[];
  /** Its colour's place in the palette; its place among the series when absent. */
  slot?: number;
}

export interface Drawing {
  /** What stands under each place: short, and in full. */
  labels: readonly { short: string; full: string }[];
  series: readonly Series[];
  /** The places follow one another in time. */
  time: boolean;
  /** One quiet line about what is left out. */
  note: string | null;
}

/** Rows as a drawing: the first column names them, each further one with numbers is a series. */
export function drawingOfRows({ columns, rows }: Rows): Drawing {
  // "12 km" is a number too, in a column that has nothing but numbers.
  const values = columns.map((_, i) => {
    const found = rows.map((r) => numberIn(r.cells[i]!.value));
    return found.some((n) => n !== null) && rows.every((r, at) => found[at] !== null || !/\p{L}/u.test(r.cells[i]!.text)) ? found : null;
  });
  const found = columns.map((column, i) => ({ column, values: values[i]! })).filter((c, i) => i > 0 && c.values !== null);
  const series = found.slice(0, MOST_SERIES).map(({ column, values: numbers }) => ({ name: column.name || "Value", values: numbers }));
  return {
    labels: rows.map((r) => ({ short: r.cells[0]?.text ?? "", full: r.cells[0]?.text ?? "" })),
    series,
    time: false,
    note: found.length > MOST_SERIES ? `The first ${MOST_SERIES} of ${found.length} columns` : null,
  };
}

export const drawingOfGroups = ({ groups, time, note }: Grouped, name: string): Drawing => ({
  labels: groups.map((g) => ({ short: g.label, full: g.title })),
  series: [{ name, values: groups.map((g) => g.value) }],
  time,
  note,
});

/** The colour of a series: its own, whatever else is drawn beside it. */
export const slotOf = (series: Series, at: number): number => (series.slot ?? at) % MOST_SERIES;

/** Whether the series can stand on one another: parts of a whole, none below nothing. */
export const canStack = ({ series }: Drawing): boolean => series.length > 1 && series.every((s) => s.values.every((v) => (v ?? 0) >= 0));

/** What the series come to at each place, one on another. */
export const totalsOf = ({ labels, series }: Drawing): (number | null)[] =>
  labels.map((_, i) => (series.every((s) => (s.values[i] ?? null) === null) ? null : Number(series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0).toPrecision(12))));

export interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

/** Round steps from `low` to `high`, about `steps` of them. Bars begin at nothing, a line may begin nearer. */
export function scaleOf(values: readonly number[], fromZero: boolean, steps = 4): Scale {
  const top = values.reduce((a, b) => Math.max(a, b), -Infinity);
  const bottom = values.reduce((a, b) => Math.min(a, b), Infinity);
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return { min: 0, max: 1, ticks: [0, 1] };
  const near = !fromZero && bottom > 0 && bottom > top * 0.6;
  const low = near ? bottom : Math.min(0, bottom);
  const high = Math.max(top, near ? top : 0);
  const rough = (high - low || Math.abs(high) || 1) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  // Things that are counted have no halves.
  const whole = values.every(Number.isInteger);
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((s) => s >= rough * 0.999 && (!whole || Number.isInteger(s))) ?? (whole ? 1 : 10 * power);
  // A line that begins above nothing does not lie on the names under it.
  const first = Math.floor(low / step + 1e-9) - (near && low % step < step * 0.2 && low > step ? 1 : 0);
  const last = Math.max(first + 1, Math.ceil(high / step - 1e-9));
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
  return { min: ticks[0]!, max: ticks.at(-1)!, ticks };
}

/** Whether a pie says it: a few parts, none below nothing, of one whole. */
export function fitsPie({ labels, series }: Drawing): boolean {
  const values = series[0]?.values ?? [];
  return series.length === 1 && labels.length <= 6 && values.every((v) => (v ?? 0) >= 0) && values.some((v) => (v ?? 0) > 0);
}

/** A part of the whole in words: "24%", "<1%". */
export function share(value: number, whole: number): string {
  const percent = (value / whole) * 100;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
}
