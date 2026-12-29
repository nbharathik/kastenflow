// How a slide is called where it is heard and not seen: on its row or its tile, when it is shown, and in a notice about it.

import type { Slide } from "@kasten-slides/wasm";

import { slideTitle } from "../dialogs/slide-title.ts";

/** The most of a title that is said: past this it is the slide being read out. */
const MOST = 80;

/** The title of a slide on one line, cut short when it is long. */
export function shortTitle(slide: Slide, most = MOST): string {
  const title = slideTitle(slide).replace(/\s+/g, " ").trim();
  return title.length > most ? `${title.slice(0, most - 1).trimEnd()}…` : title;
}

/** "Slide 2: Why tools?", and what is particular about it: that it is skipped, or a backup of the one above. `index` counts from 0. */
export function slideName(slide: Slide, index: number): string {
  const flags = `${slide.hidden ? ", skipped when presenting" : ""}${slide.backup === true && index > 0 ? ", backup" : ""}`;
  return `Slide ${index + 1}: ${shortTitle(slide)}${flags}`;
}
