// Finding the words of a search again in the sentence that was found. The
// search reads the page's Markdown and the editor its document, so the two are
// compared by their letters alone: marks, links and line ends do not count.

import type { Node } from "@milkdown/kit/prose/model";

import { findMatches } from "./find";

const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The first of `queries` that stands in `near`, and where; null when that sentence or the words are not there. */
export function matchNear(doc: Node, queries: readonly string[], near: string): { query: string; from: number } | null {
  const wanted = letters(near);
  if (!wanted) return null;
  const holds = (pos: number): boolean => {
    const $pos = doc.resolve(pos);
    const block = letters($pos.parent.textContent);
    if (block === "") return false;
    // A row of a table is one line of the file and many blocks of the page.
    if (near.includes("|") && wanted.includes(block)) return true;
    const start = block.indexOf(wanted);
    if (start < 0) return false;
    // A paragraph may be several lines of the file: the match has to stand in this one.
    const before = letters($pos.parent.textBetween(0, $pos.parentOffset)).length;
    return before >= start && before < start + wanted.length;
  };
  for (const query of queries) {
    const match = findMatches(doc, query).find((m) => holds(m.from));
    if (match) return { query, from: match.from };
  }
  return null;
}
