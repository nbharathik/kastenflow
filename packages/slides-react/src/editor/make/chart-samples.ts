// What a chart holds when the window opens, so that there is something to look at for each kind: numbers over the year for bars and lines,
// shares for a pie, places for points. Once the person has changed anything of it, the numbers are theirs and go along to every kind.

import type { ChartSeries } from "@kasten-slides/wasm";

import { newComposite } from "../composite-kinds.ts";
import type { EditorSession } from "../session/session.ts";
import { json, same } from "../panels/format/values.ts";
import { patchEach } from "../panels/format/write.ts";
import { placesPatch } from "../panels/format/composites/chart-data.ts";
import { type ChartElement, type ChartShape, isRound, shapePatch } from "../panels/format/composites/chart-shape.ts";

interface Sample {
  title: string;
  categories: string[];
  series: ChartSeries[];
  labels: boolean;
}

const sampleOf = (chart: "bar" | "pie"): Sample => {
  const { title = "", categories, series, labels } = newComposite("chart", { chart, ownTitle: true }) as ChartElement;
  return { title: title ?? "", categories, series, labels: labels === true };
};

const YEAR = sampleOf("bar");
const SHARES = sampleOf("pie");
const TARGET: Sample = { ...YEAR, title: "Sales and target", series: [{ name: "Sales", values: [15, 17, 11, 16] }, { name: "Target", values: [13, 14, 15, 16] }] };
const PLACES = [1, 2, 3, 4, 5, 6, 7, 8];
const POINTS: Sample = { title: "Measured values", categories: PLACES.map(String), series: [{ name: "Measured", values: [2, 3, 3, 5, 4, 6, 7, 7], x: PLACES }], labels: false };
const SAMPLES = [YEAR, SHARES, TARGET, POINTS];

/** The numbers this kind is shown with at first. */
const sampleFor = (shape: ChartShape): Sample => (isRound(shape) ? SHARES : shape === "scatter" ? POINTS : shape === "combo" ? TARGET : YEAR);

const numbersOf = ({ categories, series }: Pick<ChartElement, "categories" | "series">): unknown => [categories, series.map(({ name, values }) => [name, values])];

/** Whether the chart still holds only the numbers it was opened with. */
export const isSample = (chart: ChartElement): boolean => SAMPLES.some((sample) => same(numbersOf(sample), numbersOf(chart)));

/** Draws the chart as another kind: with that kind's own example while nothing was filled in, else with the person's numbers. */
export function pickShape(session: EditorSession, chart: ChartElement, shape: ChartShape): void {
  const sample = isSample(chart) ? sampleFor(shape) : null;
  const next: ChartElement = sample ? { ...chart, categories: sample.categories, series: sample.series } : chart;
  const titled = sample !== null && SAMPLES.some(({ title }) => title === chart.title);
  patchEach(session, [chart], () => ({
    ...(sample ? { categories: json(sample.categories), series: json(sample.series), labels: sample.labels, ...(titled ? { title: sample.title } : {}) } : {}),
    ...shapePatch(next, shape),
    ...(shape === "scatter" ? placesPatch(next) : {}),
  }));
}
