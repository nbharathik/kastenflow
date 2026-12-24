// What is said on a slide's section: how it arrives, and which slides morph into each other. The show in the app and the exported web
// page both name their sections with this, so a slide arrives the same way in both. reveal.js is told to cut, always; the runtime
// (`runtime/transitions.js`) reads `data-ks-fx` and plays the transition over the cut.

import { type Arrival, type Plan, arrivalOf, morphRuns } from "./plan.ts";
import type { Slide } from "@kasten-slides/wasm";

export interface SectionAttributes {
  "data-slide": string;
  "data-transition": "none";
  "data-ks-fx"?: string;
  "data-ks-dir"?: string;
  "data-ks-seconds"?: string;
  "data-auto-animate"?: string;
  "data-auto-animate-id"?: string;
  "data-auto-animate-duration"?: string;
  "data-auto-animate-easing"?: string;
}

export interface Arrivals {
  arrival(slide: Slide): Arrival;
  /** The run of morphing slides a slide belongs to, if any; a backup slide has none. */
  run(slide: Slide): string | undefined;
}

/** How each slide of a plan arrives, and the runs of morphs. */
export function arrivalsOf(plan: Plan): Arrivals {
  const runs = morphRuns(plan);
  const tops = new Set(plan.columns.map((column) => column.slides[0]?.id));
  const known = new Map(plan.columns.flatMap((column) => column.slides.map((slide) => [slide.id, arrivalOf(plan.deck, slide)] as const)));
  return {
    arrival: (slide) => known.get(slide.id) ?? arrivalOf(plan.deck, slide),
    run: (slide) => (tops.has(slide.id) ? runs.get(slide.id) : undefined),
  };
}

/** The attributes of the section of a slide. */
export function sectionAttributes(slide: Slide, arrival: Arrival, run: string | undefined): SectionAttributes {
  const attributes: SectionAttributes = { "data-slide": slide.id, "data-transition": "none" };
  if (arrival.kind !== "none") {
    // A morph that has no slide to pair with (a jump from elsewhere in the deck) is a fade.
    attributes["data-ks-fx"] = arrival.kind === "morph" ? "fade" : arrival.kind;
    attributes["data-ks-seconds"] = String(arrival.duration);
    if (arrival.direction) attributes["data-ks-dir"] = arrival.direction;
  }
  if (run !== undefined) {
    attributes["data-auto-animate"] = "";
    attributes["data-auto-animate-id"] = run;
    // How long a morph takes and how it eases is the later slide's to say, whichever way the person is going.
    if (arrival.kind === "morph") {
      attributes["data-auto-animate-duration"] = String(arrival.duration);
      if (arrival.easing) attributes["data-auto-animate-easing"] = arrival.easing;
    }
  }
  return attributes;
}
