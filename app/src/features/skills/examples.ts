// What the assistant is given to write a style down from examples: the text of
// the pages and decks picked, each cut to an equal share, and what to do.

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { Source } from "./pages";

/** The most characters sent, for all the examples together. */
export const MOST_CHARS = 24_000;
/** The most examples. */
export const MOST_EXAMPLES = 4;

export const INSTRUCTION = `These are examples that I like. Write down the style they share, as instructions for an assistant who should make new ones like them and has never seen these.

Write short, plain instructions in a list, under 250 words: how it is built up, how long the parts are, the tone and the kind of words, how titles, lists, examples and pictures are used, and what is never done. For slides also say how much stands on one slide and what the titles say.

Write only what the examples really show, and only what they have in common. Name nothing of what they are about: no names, no facts, no topics. Do not praise them. Start with the list at once, without a heading. Use the language of the examples.`;

interface DeckNode {
  [key: string]: unknown;
}

/** The words of a run list, one line for each paragraph. */
function wordsIn(node: unknown, out: string[]): void {
  if (Array.isArray(node)) return node.forEach((part) => wordsIn(part, out));
  if (typeof node !== "object" || node === null) return;
  const { runs } = node as DeckNode;
  if (Array.isArray(runs)) {
    const line = runs.map((run: DeckNode) => (typeof run?.t === "string" ? run.t : "")).join("").trim();
    if (line) out.push(line);
    return;
  }
  for (const part of Object.values(node)) wordsIn(part, out);
}

/** A deck as an outline: what each slide says, and what else stands on it. */
export function deckOutline(text: string): string {
  const deck = JSON.parse(text) as { slides?: DeckNode[] };
  return (deck.slides ?? [])
    .map((slide, i) => {
      const lines: string[] = [];
      wordsIn(slide.elements, lines);
      const kinds = (Array.isArray(slide.elements) ? (slide.elements as DeckNode[]) : []).map((el) => String(el.type)).filter((type) => type !== "text");
      return [`Slide ${i + 1}${typeof slide.layout === "string" ? ` (${slide.layout})` : ""}`, ...lines, ...(kinds.length > 0 ? [`[Also on it: ${kinds.join(", ")}]`] : [])].join("\n");
    })
    .join("\n\n");
}

/** The examples as one text, each with its name and at most its share. */
export function examplesText(examples: readonly { source: Source; text: string }[]): string {
  const share = Math.floor(MOST_CHARS / Math.max(1, examples.length));
  return examples
    .map(({ source, text }, i) => {
      const words = (source.kind === "deck" ? deckOutline(text) : splitFrontmatter(text).body).trim();
      return `Example ${i + 1}, a ${source.kind}: ${source.title}\n\n${words.length > share ? `${words.slice(0, share).trimEnd()}…` : words}`;
    })
    .join("\n\n----\n\n");
}
