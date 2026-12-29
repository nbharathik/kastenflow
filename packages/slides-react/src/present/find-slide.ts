// Finding a slide while presenting: by its number, or by words that are on it or in its notes. Pure.

import type { Slide } from "@kasten-slides/wasm";

import { slideTitle } from "../editor/dialogs/slide-title.ts";
import type { Plan } from "./plan.ts";

/** The deck's slides in the order they are shown, backup slides after their main one. */
export function slidesOf(plan: Plan): Slide[] {
  return plan.columns.flatMap((column) => column.slides);
}

/** The words written on a slide, wherever they are in it (text, a table, a diagram). */
function wordsOn(value: unknown, out: string[]): void {
  if (Array.isArray(value)) for (const one of value) wordsOn(one, out);
  else if (typeof value === "object" && value !== null)
    for (const [key, inner] of Object.entries(value)) {
      if (typeof inner !== "string") wordsOn(inner, out);
      else if (key === "t" || key === "text" || key === "code" || key === "label" || key === "title") out.push(inner);
    }
}

const plain = (text: string): string => text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

/** What each slide is found by, made once for a deck. */
export function searchText(slides: readonly Slide[]): ReadonlyMap<string, string> {
  return new Map(
    slides.map((slide) => {
      // A slide too broken to be drawn has no words to read.
      if (!Array.isArray(slide.elements)) return [slide.id, ""];
      const words: string[] = [slideTitle(slide), slide.notes ?? ""];
      wordsOn(slide.elements, words);
      return [slide.id, plain(words.join(" "))];
    }),
  );
}

/** The slides for what was typed: a number names one slide, words any slide that has all of them. Nothing typed is every slide. */
export function slidesFor(plan: Plan, texts: ReadonlyMap<string, string>, typed: string): Slide[] {
  const asked = plain(typed).trim();
  const slides = slidesOf(plan);
  if (asked === "") return slides;
  const numbered = /^\d+$/.test(asked) ? slides.filter((slide) => plan.numbers.get(slide.id) === Number(asked)) : [];
  const words = asked.split(/\s+/);
  const found = slides.filter((slide) => !numbered.includes(slide) && words.every((word) => texts.get(slide.id)?.includes(word)));
  return [...numbered, ...found];
}
