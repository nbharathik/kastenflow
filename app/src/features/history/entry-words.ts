// How much a version changed, in words: "+120 −14 words", "Properties". And
// when it was, for the bar over the page as it was.

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { wordsChanged } from "../changes/text-changes";
import { noteDiff } from "../review/change-words";
import { clock } from "../review/group";

export interface Count {
  added: number;
  removed: number;
  /** The text is not the same, though it may have the same words. */
  text: boolean;
  /** What changed at the top of the file, in words. */
  details: string[];
}

/** What changed between two versions of a page; null is a version without it. */
export function countOf(before: string | null, after: string | null): Count {
  const [a, b] = [before, after].map((text) => splitFrontmatter(text ?? "").body) as [string, string];
  // Only the tops of the files are compared: their texts were cut off.
  const top = (text: string) => splitFrontmatter(text).prefix;
  return { ...wordsChanged(a, b), text: a !== b, details: before === null || after === null ? [] : noteDiff(".md", top(before), top(after)).details };
}

/** "+120 −14 words", "Properties", or null when there is nothing to say. */
export function countText({ added, removed, text, details }: Count): string | null {
  const parts = [added > 0 && `+${added.toLocaleString()}`, removed > 0 && `−${removed.toLocaleString()}`].filter(Boolean);
  if (parts.length > 0) return `${parts.join(" ")} ${added + removed === 1 ? "word" : "words"}`;
  return text ? "Same words" : details.length > 0 ? "Properties" : null;
}

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" });
const DAY_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" });

/** "14:32, 12 December", with the year when it is not this one. */
export function whenText(time: number, now = new Date()): string {
  const day = new Date(time);
  return `${clock(time)}, ${(day.getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(day)}`;
}

const DAY_SHORT = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const DAY_YEAR_SHORT = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

/** "14:32, 12 Dec": the same for a bar with little room. */
export function whenShort(time: number, now = new Date()): string {
  const day = new Date(time);
  return `${clock(time)}, ${(day.getFullYear() === now.getFullYear() ? DAY_SHORT : DAY_YEAR_SHORT).format(day)}`;
}
