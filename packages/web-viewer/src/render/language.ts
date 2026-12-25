// Which language a page is written in, for the voice that reads it aloud and
// for hyphens. Said only when its words leave no doubt.

import { languageOf } from "@kasten-slides/react/language-of";

import type { Page } from "./tree";

/** Words enough to know a language by; a long page need not be read whole. */
const ENOUGH = 20_000;

/** The language's code (`en`, `de`), or undefined when the page does not say it clearly. Code, formulas and names of links are not its words. */
export function pageLanguage(page: Pick<Page, "blocks" | "footnotes">): string | undefined {
  const words: string[] = [];
  let length = 0;
  const look = (node: unknown): void => {
    if (length > ENOUGH || typeof node !== "object" || node === null) return;
    if (Array.isArray(node)) return node.forEach(look);
    const { type, text } = node as { type?: unknown; text?: unknown };
    if (type === "text" && typeof text === "string") {
      words.push(text);
      length += text.length;
    } else Object.values(node).forEach(look);
  };
  look(page.blocks);
  look(page.footnotes);
  return languageOf(words.join(" ")) ?? undefined;
}
