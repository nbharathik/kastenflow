// The few words a version of the deck gets in the history list: what the step was, and how many slides it changed.
// Pure; the dialog draws what these answer.

import type { Deck } from "@kasten-slides/wasm";

import type { DeckVersion } from "./history-host.ts";

/** How a version differs from the one before it. */
export interface StepSize {
  /** Slides in both versions whose content differs. */
  changed: number;
  added: number;
  removed: number;
  /** The theme or the slide size differs: the whole deck is drawn another way. */
  look: boolean;
}

/** `after` against the version before it (none: every slide of it is new). A change of look is not counted as every slide changing. */
export function stepSize(before: Deck | null, after: Deck): StepSize {
  if (before === null) return { changed: 0, added: after.slides.length, removed: 0, look: false };
  const look = JSON.stringify(before.theme) !== JSON.stringify(after.theme) || before.size.w !== after.size.w || before.size.h !== after.size.h;
  const old = new Map(before.slides.map((slide) => [slide.id, JSON.stringify(slide)] as const));
  const now = new Set(after.slides.map((slide) => slide.id));
  let changed = 0;
  let added = 0;
  for (const slide of after.slides) {
    const was = old.get(slide.id);
    if (was === undefined) added += 1;
    else if (was !== JSON.stringify(slide)) changed += 1;
  }
  const removed = before.slides.filter((slide) => !now.has(slide.id)).length;
  return { changed, added, removed, look };
}

const slides = (n: number): string => `${n} slide${n === 1 ? "" : "s"}`;

/** What the step changed, in words: "Changed 6 slides", "Added 1 slide, removed 3, changed 2", "Changed the theme". */
function changeWords(step: StepSize): string {
  const parts: string[] = [];
  const noun = (n: number): string => (parts.length === 0 ? slides(n) : String(n));
  if (step.added > 0) parts.push(`added ${noun(step.added)}`);
  if (step.removed > 0) parts.push(`removed ${noun(step.removed)}`);
  if (step.changed > 0) parts.push(`changed ${noun(step.changed)}`);
  if (parts.length === 0) return step.look ? "Changed the theme" : "No change to the slides";
  const text = parts.join(", ") + (step.look ? " and the theme" : "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The short label of a version. `step` is how it differs from the version before it, once that is known. */
export function versionWords(version: DeckVersion, step?: StepSize): string {
  switch (version.what) {
    case "name":
      return `Named “${version.label ?? version.summary}”`;
    case "create":
      return "Deck created";
    case "import":
      return "Imported";
    case "restore":
      return "Brought back an older version";
    default:
      break;
  }
  if (!step) return version.assistant ? "Changed by the assistant" : "Changed";
  return changeWords(step);
}
