// About how long the talk takes: the last rehearsal for the slides it timed, and a guess for the rest from the notes, or from the words on
// the slide where there are no notes. It says which of the two it is.

import type { Element, Slide, Text } from "@kasten-slides/wasm";

import { STEADY_WPM, wordsIn } from "../../present/rehearsal-pace.ts";
import type { RehearsalRecord } from "../../present/rehearsal.ts";

/** Nobody leaves a slide sooner than this, on the whole. */
const LEAST_MS = 20_000;
/** Fewer words of notes than this are a reminder, not what is said. */
const LEAST_NOTE_WORDS = 5;

const inText = (text: Text | null | undefined): number => (text?.paragraphs ?? []).reduce((sum, paragraph) => sum + wordsIn(paragraph.runs.map((run) => run.t).join("")), 0);

function inElement(element: Element): number {
  if (element.type === "text" || element.type === "shape") return inText(element.text);
  if (element.type === "table") return element.rows.reduce((sum, row) => sum + row.cells.reduce((cells, cell) => cells + inText(cell.text), 0), 0);
  if (element.type === "group") return element.children.reduce((sum, child) => sum + inElement(child), 0);
  return 0;
}

const guesses = new WeakMap<Slide, { ms: number; notes: boolean }>();

function guessOf(slide: Slide): { ms: number; notes: boolean } {
  let guess = guesses.get(slide);
  if (!guess) {
    const said = wordsIn(slide.notes);
    const notes = said >= LEAST_NOTE_WORDS;
    const words = notes ? said : slide.elements.reduce((sum, element) => sum + inElement(element), 0);
    guess = { ms: Math.max(LEAST_MS, (words / STEADY_WPM) * 60_000), notes };
    guesses.set(slide, guess);
  }
  return guess;
}

/** The line about the time, such as "About 9 minutes, from your last rehearsal"; null when no slide is shown. `runs` are oldest first. */
export function talkTime(slides: readonly Slide[], runs: readonly RehearsalRecord[]): string | null {
  // A backup slide is passed over unless somebody asks for it.
  const shown = slides.filter((slide) => !slide.hidden && !slide.backup);
  if (shown.length === 0) return null;
  const timed = new Map((runs.at(-1)?.slides ?? []).map((slide) => [slide.id, slide.ms]));
  let total = 0;
  let rehearsed = 0;
  let notes = false;
  for (const slide of shown) {
    const ms = timed.get(slide.id) ?? 0;
    if (ms > 0) {
      total += ms;
      rehearsed += 1;
    } else {
      const guess = guessOf(slide);
      total += guess.ms;
      notes ||= guess.notes;
    }
  }
  const minutes = Math.round(total / 60_000);
  const long = minutes < 1 ? "Less than a minute" : minutes === 1 ? "About 1 minute" : `About ${minutes} minutes`;
  if (rehearsed === shown.length) return `${long}, from your last rehearsal`;
  if (rehearsed > 0) return `${long}, partly from your last rehearsal, the rest a guess`;
  return `${long}, a guess from ${notes ? "your notes and words" : "the words on your slides"}`;
}
