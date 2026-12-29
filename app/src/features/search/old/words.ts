// How a piece of removed text is shown in one line: from a little before the
// first word found, on one line, without the mark of a list or a heading.

import { isoDay } from "../../../lib/dates";
import type { OldText, Span } from "../../../lib/vault/types";
import { shortDay } from "../../review/group";

const LEAD = 48;
const MOST = 220;
const MARK = /^\s*(?:(?:#{1,6}|[-*+>]|\d+[.)])\s+)+(?:\[[ xX]\]\s+)?/;

export interface Excerpt {
  text: string;
  marks: Span[];
}

export function excerptOf({ text, marks }: Pick<OldText, "text" | "marks">): Excerpt {
  const start = MARK.exec(text)?.[0].length ?? 0;
  const first = marks[0]?.[0] ?? start;
  let from = start;
  if (first - start > LEAD) {
    // From the beginning of a word.
    const space = text.slice(0, first - LEAD + 12).lastIndexOf(" ");
    from = Math.max(start, space > first - LEAD - 12 ? space + 1 : first - LEAD);
  }
  const to = Math.min(text.length, from + MOST);
  const lead = from > start ? "…" : "";
  const shift = lead.length - from;
  return {
    text: lead + text.slice(from, to).replace(/\s/g, " ") + (to < text.length ? "…" : ""),
    marks: marks.filter(([a, b]) => a >= from && b <= to).map(([a, b]) => [a + shift, b + shift]),
  };
}

/** The day it was taken out, and by whom. */
export function removedWords(hit: Pick<OldText, "removed" | "by">): string {
  return `Removed ${shortDay(isoDay(new Date(hit.removed)))}${hit.by ? ` by ${hit.by}` : ""}`.replace(/ (Today|Yesterday)/, (word) => word.toLowerCase());
}

const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)[ \t#]*$/;

/** The heading `text` stood under in `body`; null above the first one, or when it is not there. */
export function headingOver(body: string, text: string): string | null {
  const at = body.replace(/\r\n/g, "\n").indexOf(text);
  if (at < 0) return null;
  let heading: string | null = null;
  let fence = false;
  for (const line of body.replace(/\r\n/g, "\n").slice(0, at).split("\n").slice(0, -1)) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    else if (!fence) heading = HEADING.exec(line)?.[1]?.trim() || heading;
  }
  return heading;
}
