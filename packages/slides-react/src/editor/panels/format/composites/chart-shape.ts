// What a chart is drawn as. The deck keeps it as the plain `kind` every build reads and, where that is not enough, a `spec` in the shape
// of a Vega-Lite spec: these functions read one word out of the two, and write the patch that makes a chart another one. They say the
// same as the engine's `ChartShape`.

import type { ChartKind, ChartMark, ChartSpec, Element } from "@kasten-slides/wasm";

import type { Patch } from "../../../session/elements.ts";
import { json } from "../values.ts";

export type ChartElement = Extract<Element, { type: "chart" }>;
export type ChartShape = "column" | "stackedColumn" | "line" | "area" | "stackedArea" | "pie" | "doughnut" | "scatter" | "combo";

interface Fields {
  label: string;
  kind: ChartKind;
  mark?: ChartMark;
  stack?: boolean;
  ring?: boolean;
}

/** Each shape by name, with what the chart says when it is that. */
export const SHAPES: Readonly<Record<ChartShape, Fields>> = {
  column: { label: "Bars", kind: "bar" },
  stackedColumn: { label: "Stacked bars", kind: "bar", mark: "bar", stack: true },
  line: { label: "Line", kind: "line" },
  area: { label: "Area", kind: "line", mark: "area" },
  stackedArea: { label: "Stacked area", kind: "line", mark: "area", stack: true },
  pie: { label: "Pie", kind: "pie" },
  doughnut: { label: "Doughnut", kind: "pie", mark: "arc", ring: true },
  scatter: { label: "Points", kind: "line", mark: "point" },
  combo: { label: "Bars and a line", kind: "bar" },
};

/** The share of a doughnut left empty in the middle, unless the chart says another. */
const HOLE = 0.5;

const PLAIN: Record<ChartKind, ChartMark> = { bar: "bar", line: "line", pie: "arc" };

export const isRound = (shape: ChartShape): boolean => shape === "pie" || shape === "doughnut";

export function shapeOf(chart: Pick<ChartElement, "kind" | "series" | "spec">): ChartShape {
  const marks = chart.series.map((series) => series.mark);
  if (marks.includes("bar") && marks.includes("line")) return "combo";
  const stacked = chart.spec?.encoding?.y?.stack === true;
  switch (chart.spec?.mark ?? PLAIN[chart.kind]) {
    case "point":
      return "scatter";
    case "arc":
      return (chart.spec?.innerRadius ?? 0) > 0 ? "doughnut" : "pie";
    case "area":
      return stacked ? "stackedArea" : "area";
    case "bar":
      return stacked ? "stackedColumn" : "column";
    default:
      return "line";
  }
}

/** The patch of a chart's `spec` that sets these fields (null takes one away). Nothing is left of a spec that would say nothing. */
function specPatch(spec: ChartSpec | null | undefined, set: { mark?: ChartMark | null; innerRadius?: number | null; x?: Patch; y?: Patch }): Patch {
  const { x, y, ...plain } = set;
  const change = { ...plain, ...(x || y ? { encoding: { ...(x ? { x } : {}), ...(y ? { y } : {}) } } : {}) };
  const merged = merge((spec ?? {}) as Record<string, unknown>, change);
  if (Object.keys(merged).length === 0) return { spec: null };
  return { spec: json(spec ? change : merged) };
}

/** A merge patch laid on an object: null takes a field away, and an object with nothing left in it goes too. */
function merge(into: Record<string, unknown>, change: Record<string, unknown>): Record<string, unknown> {
  const out = { ...into };
  for (const [key, value] of Object.entries(change)) {
    const is = value !== null && typeof value === "object" && !Array.isArray(value);
    const next = is ? merge((out[key] ?? {}) as Record<string, unknown>, value as Record<string, unknown>) : value;
    if (next === null || (is && Object.keys(next as object).length === 0)) delete out[key];
    else out[key] = next;
  }
  return out;
}

/** The patch that draws the chart as `shape`. Its numbers, names and titles stay. */
export function shapePatch(chart: ChartElement, shape: ChartShape): Patch {
  const { kind, mark, stack, ring } = SHAPES[shape];
  const { spec } = chart;
  const series = chart.series.map(({ mark: was, ...rest }, i) => (shape === "combo" ? { ...rest, mark: was === "bar" || was === "line" ? was : i === 0 ? "bar" : "line" } : rest));
  // All bars or all lines is not a combination: the first is bars and the others are lines.
  if (shape === "combo" && new Set(series.map((s) => (s as { mark?: string }).mark)).size < 2) series.forEach((s, i) => Object.assign(s, { mark: i === 0 ? "bar" : "line" }));
  return {
    kind,
    ...(shape === "combo" || chart.series.some((s) => s.mark) ? { series: json(series) } : {}),
    ...specPatch(spec, { mark: mark ?? null, innerRadius: ring ? (spec?.innerRadius ?? HOLE) : null, y: { stack: stack ? true : null } }),
  };
}

/** The words at an axis: under the chart (`x`) or at its side (`y`). */
export const axisTitle = (chart: Pick<ChartElement, "spec">, axis: "x" | "y"): string => chart.spec?.encoding?.[axis]?.title ?? "";
export const axisTitlePatch = (chart: ChartElement, axis: "x" | "y", words: string): Patch => specPatch(chart.spec, { [axis]: { title: words.trim() || null } });

/** The ways a number is written on a chart, by the pattern the deck keeps. */
export const FORMATS: readonly { value: string; label: string }[] = [
  { value: "", label: "As they are" },
  { value: "#,##0", label: "1,234" },
  { value: "#,##0.0", label: "1,234.5" },
  { value: "#,##0.00", label: "1,234.56" },
  { value: "0%", label: "25% (of 0.25)" },
  { value: '0"%"', label: "25% (of 25)" },
  { value: "$#,##0", label: "$1,234" },
  { value: "€#,##0", label: "€1,234" },
];
export const numberFormat = (chart: Pick<ChartElement, "spec">): string => chart.spec?.encoding?.y?.format ?? "";
export const numberFormatPatch = (chart: ChartElement, format: string): Patch => specPatch(chart.spec, { y: { format: format || null } });
