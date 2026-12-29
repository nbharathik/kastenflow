// A found sentence as a reader sees it: without the signs Markdown is written
// with, and the lit words still where they are. Signs that were searched for
// themselves stay. Pure.

import type { Span } from "./vault/search-types";

/** What stands at the start of a line (after the dots of a cut one), a link's address, and the signs round words. */
const SIGNS = /^(?:\s*(?:[-*+>]|#{1,6}|\d+[.)])\s+)*(?:\[[ xX]\]\s+|\[![\w-]+\][+-]?\s*)?|\[\[(?:[^[\]|]*\|)?|\]\]|\*\*|~~|`/g;

export function plainMarks(text: string, marks: readonly Span[]): { text: string; marks: Span[] } {
  const cuts: Span[] = [];
  for (const match of text.matchAll(SIGNS)) {
    const from = match.index;
    const to = from + match[0].length;
    if (to > from && !marks.some(([a, b]) => a < to && b > from)) cuts.push([from, to]);
  }
  if (cuts.length === 0) return { text, marks: [...marks] };
  let out = "";
  let done = 0;
  for (const [from, to] of cuts) {
    out += text.slice(done, from);
    done = to;
  }
  const at = (index: number) => index - cuts.reduce((gone, [from, to]) => gone + Math.max(0, Math.min(to, index) - from), 0);
  return { text: out + text.slice(done), marks: marks.map(([from, to]): Span => [at(from), at(to)]) };
}
