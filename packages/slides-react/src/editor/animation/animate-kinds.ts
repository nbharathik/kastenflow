// What the picked things are together, and the ways such a thing could move. A menu asks this, so it stays small; what the things say is
// worked out in `animate-this.ts` when somebody asks for an animation.

import type { Element, Text } from "@kasten-slides/wasm";

import { isAnimation } from "../../animation/use.ts";
import { generatorOf } from "../code-picture/model.ts";
import { diagramOf } from "../diagrams.ts";

export type Kind = "list" | "chart" | "table" | "diagram" | "formula" | "code" | "several";

/** The paragraphs that say something. */
export const written = (text: Text | null | undefined): Text["paragraphs"] => (text?.paragraphs ?? []).filter((p) => p.runs.some((run) => run.t.trim() !== ""));

/** What one thing is; null for one there is nothing to animate of (a photo, a single line of words, a film). */
function kindOne(element: Element): Kind | null {
  switch (element.type) {
    case "text":
      return written(element.text).length > 1 ? "list" : null;
    case "chart":
    case "token-probs":
      return "chart";
    case "table":
      return "table";
    case "math":
      return "formula";
    case "code":
      return "code";
    case "group":
    case "card-grid":
      return "diagram";
    case "image":
      return isAnimation(element) ? null : generatorOf(element) ? "code" : diagramOf(element) ? "diagram" : null;
    default:
      return null;
  }
}

/** What the picked things are together; null when they cannot be animated. An animation is changed by asking for a change, not made again. */
export function kindOf(elements: readonly Element[]): Kind | null {
  if (elements.length === 0 || elements.some(isAnimation)) return null;
  if (elements.length === 1) return kindOne(elements[0] as Element);
  const drawn = (e: Element): boolean => e.type === "shape" || e.type === "line" || e.type === "connector" || e.type === "group";
  const words = (e: Element): boolean => e.type === "text";
  if (elements.every((e) => drawn(e) || words(e)) && elements.some(drawn)) return "diagram";
  if (elements.every(words)) return "list";
  const kinds = new Set(elements.flatMap((e) => kindOne(e) ?? []));
  return kinds.size === 0 ? null : kinds.size === 1 && elements.every((e) => kindOne(e) !== null) ? ([...kinds][0] as Kind) : "several";
}

/** A few ways it could move, the likeliest first. */
export function suggestionsFor(kind: Kind, elements: readonly Element[]): string[] {
  switch (kind) {
    case "list":
      return ["One point after the other", "Bring out each point in turn", "Draw a small picture for each point"];
    case "chart": {
      const chart = elements.find((e) => e.type === "chart");
      const mark = chart?.spec?.mark ?? (chart?.kind === "pie" ? "arc" : chart?.kind) ?? "bar";
      const first = mark === "arc" ? "Open the slices one by one" : mark === "point" ? "Let the points appear in turn" : mark === "bar" ? "Grow the bars" : "Draw the line from left to right";
      const years = chart?.categories.length ? chart.categories.every((c) => /^\s*(?:19|20)\d\d\s*$/.test(c)) : false;
      return [first, ...(mark === "arc" ? [] : [years ? "Build it up year by year" : "Build it up group by group"]), "Let me change the numbers"];
    }
    case "table":
      return ["One row after the other", "Bring out the numbers that matter", "Sort the rows"];
    case "formula":
      return ["Change it term by term", "Say what each part means", "Show it with a slider"];
    case "code":
      return ["Walk through it", "Show what the variables hold", "Run it step by step"];
    case "diagram":
      return ["Follow the arrows", "Build it up part by part", "Send something through it"];
    case "several":
      return ["One thing after the other", "Bring out each thing in turn"];
  }
}
