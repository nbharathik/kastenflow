import type { Deck } from "@kasten-slides/wasm";

/** The two slides that say most about a design in a small picture: a large figure, and a chart in its accent or a picture, else the next two. */
export function telling(deck: Deck | null): [number, number] {
  const at = (layouts: string[], otherwise: number) => {
    const found = deck?.slides.findIndex((slide) => layouts.includes(slide.layout)) ?? -1;
    return found < 0 ? otherwise : found;
  };
  // Only the example slides have a chart.
  const chart = at(["chart"], -1);
  return [at(["big-number"], 2), chart < 0 ? at(["title-image"], 3) : chart];
}
