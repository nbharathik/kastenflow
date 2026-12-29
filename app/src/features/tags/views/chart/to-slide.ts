// A chart put on a slide of its own, in a new presentation or at the end of
// one: a real chart there, with the numbers it has now. It remembers the
// tag's chart it is of, so the presentation says when these have changed.

import { type ChartShape, newChartFrom } from "@kasten-slides/react";
import { DeckEngine, loadSlides } from "@kasten-slides/wasm";

import type { ChartKind, VaultClient } from "../../../../lib/vault/types";
import { flushPath } from "../../../workspace/page/open-page";
import { makeDeck } from "../../../slides/make-deck";
import { numbersOf, type ChartData } from "./data";

const SHAPES: Record<Exclude<ChartKind, "number">, [ChartShape, ChartShape]> = { column: ["column", "stackedColumn"], bar: ["column", "stackedColumn"], line: ["line", "line"], area: ["area", "stackedArea"], pie: ["pie", "pie"], ring: ["doughnut", "doughnut"] };

export interface OnSlide {
  data: ChartData;
  /** The slide's title. */
  title: string;
  /** The tag and the name of the saved chart; null when it is of no tag, and then it keeps its numbers. */
  from: { tag: string; view: string } | null;
}

/** Adds the slide to the deck's text; gives the new text. */
export function withChartSlide(text: string, { data, title, from }: OnSlide): string {
  const { settings, drawing } = data;
  if (settings.kind === "number") throw new Error("One number is no chart for a slide");
  const engine = DeckEngine.open(text);
  try {
    const { w, h } = engine.deck.size;
    const box = { x: Math.round(w * 0.0625), y: Math.round(h * 0.24), w: Math.round(w * 0.875), h: Math.round(h * 0.68) };
    const stacked = drawing.series.length > 1 && (settings.measure === "count" || settings.measure === "sum");
    const chart = newChartFrom({ place: { kind: "tag", tag: from?.tag ?? "", view: from?.view }, table: numbersOf(data) }, SHAPES[settings.kind][stacked ? 1 : 0], box);
    if (!chart) throw new Error("This chart has nothing to draw");
    if (!from) delete chart.source;
    const layout = engine.deck.theme.layouts.some((l) => l.name === "title-only") ? "title-only" : null;
    const [{ slide }] = engine.applyBatch([["add_slide", { layout, content: { title } }]]) as unknown as [{ slide: string }];
    engine.applyBatch([["add_elements", { slide: slide ?? engine.deck.slides.at(-1)!.id, elements: [chart] }]] as never);
    return engine.save();
  } finally {
    engine.dispose();
  }
}

/** Puts the chart at the end of the deck at `path`, or in a new one; gives the deck's path. */
export async function putOnSlide(client: VaultClient, path: string | null, chart: OnSlide): Promise<string> {
  await loadSlides();
  const to = path ?? (await makeDeck(client, { title: chart.title, template: "Light", examples: false }));
  // It may be open, with edits that are not in its file yet.
  await flushPath(to);
  const file = await client.deck(to);
  const saved = await client.saveDeck(to, withChartSlide(file.text, chart), file.hash);
  if (saved.status === "conflict") throw new Error("The presentation changed at the same moment. Try again");
  return to;
}
