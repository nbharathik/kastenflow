// A suggestion against the page as it is now: which of its changes can still
// be made, and the texts that keeping or leaving out one of them gives. Pure,
// so the rules are easy to test; what is written goes through the core, which
// merges it with anything that came in between.

import { joined, made, takenBack, textChanges, textWith, type TextChange, type TextChanges } from "../changes/text-changes";

/** What an agent wants of a page's text, and the text it wanted it of. */
export interface Wanted {
  before: string;
  after: string;
  /** It may take the place of what the person wrote in the same block: a change that was held back for exactly that. */
  over?: boolean;
}

export interface Fitted {
  /** From the page as it is to the page with the changes that fit. */
  all: TextChanges;
  /** How many changes are to words the person changed since: they are not among them. */
  apart: number;
  /** The page with those as well, in the place of what the person wrote there. */
  whole: string;
}

const part = (text: string, { from, to }: { from: number; to: number }) => text.slice(from, to);

/** `before` with the changes that `now` has already: kept just before the app ended, or typed by the person in the same words. */
function caughtUp(before: string, now: string, after: string): string {
  const mine = new Set(textChanges(before, now).changes.map((change) => change.parts.map((p) => `${p.beforeBlocks.from}-${p.beforeBlocks.to}:${part(now, p.after)}`).join("\n")));
  if (mine.size === 0) return before;
  const all = textChanges(before, after);
  return textWith(all, (change) => mine.has(change.parts.map((p) => `${p.beforeBlocks.from}-${p.beforeBlocks.to}:${part(after, p.after)}`).join("\n")));
}

export function fitted({ before, after, over = false }: Wanted, now: string): Fitted {
  if (before === now) return { all: textChanges(now, after), apart: 0, whole: after };
  const { text, apart, theirs } = joined(caughtUp(before, now, after), now, after);
  return over ? { all: textChanges(now, theirs), apart: 0, whole: theirs } : { all: textChanges(now, text), apart, whole: theirs };
}

const words = ({ before, after }: TextChanges, { kind, parts }: TextChange) => JSON.stringify([kind, parts.map((p) => [part(before, p.before).trim(), part(after, p.after).trim()])]);

/** The change of `all` that is `change` of `was`: the same words exchanged, the nearest to its place when there are several. */
export function sameChange(all: TextChanges, change: TextChange, was: TextChanges): TextChange | undefined {
  const wanted = words(was, change);
  const place = was.changes.indexOf(change) - was.changes.length;
  return all.changes
    .filter((one) => words(all, one) === wanted)
    .sort((a, b) => Math.abs(all.changes.indexOf(a) - all.changes.length - place) - Math.abs(all.changes.indexOf(b) - all.changes.length - place))[0];
}

/** One step of deciding: what the page says after it (null: as before), and what still waits then (null: nothing). */
export interface Step {
  body: string | null;
  rest: string | null;
}

/** Keeping `change`, or everything that fits. */
export function keeping({ all, apart, whole }: Fitted, change: TextChange | null): Step {
  const left = change ? all.changes.length - 1 : 0;
  return { body: change ? made(all, change) : all.after, rest: left === 0 && apart === 0 ? null : whole };
}

/** Leaving `change` out. */
export function leaving({ all, apart, whole }: Fitted, change: TextChange): Step {
  const without = takenBack(all, change);
  if (apart === 0) return { body: null, rest: all.changes.length === 1 ? null : without };
  return { body: null, rest: joined(all.after, without, whole).text };
}

/** The words of a change, to tell an agent which one is meant. */
export function wordsOf(all: TextChanges, { kind, parts }: TextChange): { before: string; after: string } {
  const [first, last] = [parts[0]!, parts.at(-1)!];
  return { before: kind === "added" ? "" : part(all.before, first.before).trim(), after: kind === "removed" ? "" : part(all.after, last.after).trim() };
}

/** Whose change it is, and the change in that one's own words. */
export interface Owned {
  index: number;
  change: TextChange;
}

/** Several suggestions for one page drawn as one: null when two of them are to the same block, or cannot be told apart. */
export function together(fits: readonly Fitted[]): { all: TextChanges; owner: Map<TextChange, Owned> } | null {
  const now = fits[0]!.all.before;
  let text = now;
  for (const { all } of fits) {
    const next = joined(now, text, all.after);
    if (next.apart > 0) return null;
    text = next.text;
  }
  const all = fits.length === 1 ? fits[0]!.all : textChanges(now, text);
  const owner = new Map<TextChange, Owned>();
  fits.forEach((fit, index) => {
    for (const change of fit.all.changes) {
      const mine = all.changes.filter((one) => !owner.has(one) && words(all, one) === words(fit.all, change));
      const at = (one: TextChange) => Math.abs(one.parts[0]!.before.from - change.parts[0]!.before.from);
      const drawn = mine.sort((a, b) => at(a) - at(b))[0];
      if (drawn) owner.set(drawn, { index, change });
    }
  });
  return owner.size === all.changes.length && owner.size === fits.reduce((sum, fit) => sum + fit.all.changes.length, 0) ? { all, owner } : null;
}
