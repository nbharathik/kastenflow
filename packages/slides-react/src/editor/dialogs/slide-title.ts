import type { Element, Slide, Text } from "@kasten-slides/wasm";

const wordsOf = (text: Text | null | undefined): string =>
  (text?.paragraphs ?? [])
    .map((paragraph) => paragraph.runs.map((run) => run.t).join(""))
    .join(" ")
    .trim();

const textIn = (element: Element): string => (element.type === "text" ? wordsOf(element.text) : element.type === "shape" ? wordsOf(element.text) : "");

/** The most letters of a slide's words that stand in for a title. */
const MOST = 80;

/** The start of some words, whole words of it. */
function startOf(words: string): string {
  if (words.length <= MOST) return words;
  const cut = words.slice(0, MOST);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), MOST / 2)).trimEnd()}…`;
}

/** What to call a slide in a list: its title, else the first words on it, else that it has none. */
export function slideTitle(slide: Slide): string {
  const title = slide.elements?.find((e) => (e.placeholder === "title" || e.placeholder === "quote" || e.placeholder === "number") && textIn(e) !== "");
  if (title) return textIn(title);
  const first = slide.elements?.find((e) => textIn(e) !== "");
  return first ? startOf(textIn(first)) : "Untitled slide";
}
