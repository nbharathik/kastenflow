// Which letters of a row were typed, to light in it, and what a row says
// about when its file changed.

import type { Span } from "../../../../../lib/vault/search-types";
import { daysBetween, isoDay, nearDay } from "../../../../../lib/dates";

/** Where `query` stands in `text`: all of it, else each of its words. None when neither does (a match by first letters, or with a typo). */
export function marksIn(text: string, query: string): Span[] | undefined {
  const at = text.toLowerCase();
  const q = query.trim().toLowerCase();
  // A letter that grows in lower case would move the marks after it.
  if (!q || at.length !== text.length) return undefined;
  const whole = at.indexOf(q);
  if (whole >= 0) return [[whole, whole + q.length]];
  const spans = q
    .split(/\s+/)
    .map((word): Span => [at.indexOf(word), at.indexOf(word) + word.length])
    .filter(([from]) => from >= 0)
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const apart: Span[] = [];
  for (const span of spans) if (span[0] >= (apart.at(-1)?.[1] ?? 0)) apart.push(span);
  return apart.length > 0 ? apart : undefined;
}

/** "today", "yesterday", "3 days ago", then the day. Nothing for a file whose time is not known. */
export function changed(millis: number, now: number): string | undefined {
  if (!millis) return undefined;
  const day = isoDay(new Date(millis));
  const today = isoDay(new Date(now));
  const ago = daysBetween(day, today);
  if (ago <= 0) return "today";
  if (ago === 1) return "yesterday";
  return ago < 7 ? `${ago} days ago` : nearDay(day, today);
}
