// The words of a stretch of a page with where each stands, so a passage can
// be found again and told apart from one that was changed. Spaces do not
// count: they are what a selection, a chat and the editor write differently.
// What is not text (a picture, a link to a page) counts as one letter.

import type { Node } from "@milkdown/kit/prose/model";

import type { AiRange } from "./ai";

/** Stands for a thing in the page that is not text. */
const THING = "\uFFFC";

export interface Words {
  text: string;
  /** Where each letter of `text` starts in the document, and where it ends. */
  from: number[];
  to: number[];
}

/** The words of `doc` between two places. */
export function wordsIn(doc: Node, from = 0, to = doc.content.size): Words {
  const words: Words = { text: "", from: [], to: [] };
  const add = (letter: string, at: number, end: number) => {
    words.text += letter;
    words.from.push(at);
    words.to.push(end);
  };
  if (to <= from) return words;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText) {
      const text = node.text ?? "";
      for (let i = Math.max(0, from - pos); i < text.length && pos + i < to; i++) if (/\S/.test(text[i]!)) add(text[i]!, pos + i, pos + i + 1);
    } else if (node.isLeaf && node.type.name !== "hardbreak" && pos >= from && pos + node.nodeSize <= to) add(THING, pos, pos + node.nodeSize);
  });
  return words;
}

/** The letters of `text` as `wordsIn` counts them. */
export const lettersOf = (text: string): string => text.replace(/\s+/g, "");

/** `range` without the empty ends it may have; null when no words are in it. */
export function tight(doc: Node, range: AiRange): AiRange | null {
  const words = wordsIn(doc, range.from, range.to);
  return words.text ? { from: words.from[0]!, to: words.to.at(-1)! } : null;
}

/** Where `letters` stand in the page: the one place, or why there is not one. */
export function findWords(doc: Node, letters: string): AiRange | "missing" | "twice" {
  if (!letters) return "missing";
  const words = wordsIn(doc);
  const at = words.text.indexOf(letters);
  if (at < 0) return "missing";
  if (words.text.indexOf(letters, at + 1) >= 0) return "twice";
  return { from: words.from[at]!, to: words.to[at + letters.length - 1]! };
}
