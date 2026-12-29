// What differs between two versions of a page's text: first by whole blocks,
// then which of those are the same block with other words. One change can be
// taken back, or made, without the rest: the text outside it stays byte for
// byte. Pure and quick, so it can run where nothing is drawn: which blocks
// changed, how many words, and what of two people's changes goes together.

import { alignSequences } from "../pages/markdown/align";
import { detectEol } from "../pages/markdown/codec";
import { blocksOf, type TextBlock } from "./blocks";
import { countWords, likeness } from "./words";

export interface Span {
  from: number;
  to: number;
}

/** One place a change is at: the blocks in each version (by number, the end not included), and the text to exchange for one another. */
export interface ChangePart {
  beforeBlocks: Span;
  afterBlocks: Span;
  before: Span;
  after: Span;
}

export type ChangeKind = "added" | "removed" | "changed" | "moved";

export interface TextChange {
  /** The same for the same change in the same two texts. */
  id: string;
  kind: ChangeKind;
  /** One; two for a block that moved: where it left, and where it went. */
  parts: ChangePart[];
}

export interface TextChanges {
  before: string;
  after: string;
  beforeBlocks: TextBlock[];
  afterBlocks: TextBlock[];
  /** In the order of the new version. */
  changes: TextChange[];
}

/** Two blocks with this much in common are one block that was changed. */
const ALIKE = 0.4;
/** Past this many pairs in one stretch the blocks are not weighed against each other. */
const MOST_PAIRS = 10_000;
/** A block shorter than this that is gone here and new there is not said to have moved. */
const MOVED_LENGTH = 12;

/** A stretch of blocks in both versions that take each other's place. */
interface Stretch {
  a: Span;
  b: Span;
}

export function textChanges(before: string, after: string): TextChanges {
  const [a, b] = [blocksOf(before), before === after ? [] : blocksOf(after)];
  const nothing = { before, after, beforeBlocks: a, afterBlocks: before === after ? a : b, changes: [] };
  if (before === after) return nothing;
  const match = alignSequences(a.map((x) => x.key), b.map((x) => x.key), Object.is);
  const moved = movesIn(a, b, match);
  const cameFrom = new Map([...moved].map(([i, j]) => [j, i]));

  const stretches: Stretch[] = [];
  let [i, j] = [0, 0];
  for (let next = 0; next <= a.length; next++) {
    if (next < a.length && match[next]! < 0) continue;
    const to = next < a.length ? match[next]! : b.length;
    if (i < next || j < to) stretches.push(...split(a, b, { from: i, to: next }, { from: j, to }, moved, cameFrom));
    [i, j] = [next + 1, to + 1];
  }

  const changes: TextChange[] = [];
  const goes = new Map<number, ChangePart>();
  const comes = new Map<number, TextChange>();
  for (const stretch of stretches) {
    const part = partOf(before, after, a, b, stretch);
    const { a: x, b: y } = stretch;
    if (x.to > x.from && y.from === y.to && moved.has(x.from)) {
      goes.set(x.from, part);
      continue;
    }
    const kind: ChangeKind = x.from === x.to ? "added" : y.from === y.to ? "removed" : "changed";
    const change: TextChange = { id: `${x.from}-${x.to}:${y.from}-${y.to}`, kind, parts: [part] };
    const source = kind === "added" ? cameFrom.get(y.from) : undefined;
    if (source !== undefined) {
      change.kind = "moved";
      comes.set(source, change);
    }
    changes.push(change);
  }
  for (const [source, change] of comes) change.parts.unshift(goes.get(source)!);
  return { ...nothing, afterBlocks: b, changes };
}

/** Blocks that are gone from one place and stand, word for word, in one other. */
function movesIn(a: readonly TextBlock[], b: readonly TextBlock[], match: readonly number[]): Map<number, number> {
  const taken = new Set(match);
  const places = new Map<string, number>();
  b.forEach((block, j) => {
    if (!taken.has(j) && block.src.length >= MOVED_LENGTH) places.set(block.key, places.has(block.key) ? -1 : j);
  });
  const moved = new Map<number, number>();
  const seen = new Set<string>();
  a.forEach((block, i) => {
    const j = match[i]! < 0 ? places.get(block.key) : undefined;
    if (j === undefined || j < 0) return;
    // Twice in the old version: which of them it was cannot be told.
    if (seen.has(block.key)) moved.forEach((to, from) => to === j && moved.delete(from));
    else moved.set(i, j);
    seen.add(block.key);
  });
  return moved;
}

/** A stretch where nothing is the same, as its single changes: each moved block, each block with other words, and what is left between them. */
function split(a: readonly TextBlock[], b: readonly TextBlock[], x: Span, y: Span, moved: ReadonlyMap<number, number>, cameFrom: ReadonlyMap<number, number>): Stretch[] {
  const pairs = pairsIn(a, b, x, y, moved, cameFrom);
  const out: Stretch[] = [];
  let [i, j] = [x.from, y.from];
  /** What stands between two pairs, with the moved blocks by themselves. */
  const between = (toA: number, toB: number) => {
    let [fromA, fromB] = [i, j];
    const rest = (endA: number, endB: number) => {
      if (fromA < endA || fromB < endB) out.push({ a: { from: fromA, to: endA }, b: { from: fromB, to: endB } });
      [fromA, fromB] = [endA, endB];
    };
    for (; i < toA; i++) {
      if (!moved.has(i)) continue;
      rest(i, fromB);
      out.push({ a: { from: i, to: i + 1 }, b: { from: fromB, to: fromB } });
      fromA = i + 1;
    }
    for (; j < toB; j++) {
      if (!cameFrom.has(j)) continue;
      rest(toA, j);
      out.push({ a: { from: toA, to: toA }, b: { from: j, to: j + 1 } });
      [fromA, fromB] = [toA, j + 1];
    }
    rest(toA, toB);
  };
  for (const [p, q] of pairs) {
    between(p, q);
    out.push({ a: { from: p, to: p + 1 }, b: { from: q, to: q + 1 } });
    [i, j] = [p + 1, q + 1];
  }
  between(x.to, y.to);
  return out;
}

/** The blocks of a stretch that are one block with other words, in order: as alike as can be, all together. */
function pairsIn(a: readonly TextBlock[], b: readonly TextBlock[], x: Span, y: Span, moved: ReadonlyMap<number, number>, cameFrom: ReadonlyMap<number, number>): [number, number][] {
  const left = range(x).filter((i) => !moved.has(i));
  const right = range(y).filter((j) => !cameFrom.has(j));
  const [n, m] = [left.length, right.length];
  if (n === 0 || m === 0) return [];
  if (n * m > MOST_PAIRS) return n === m ? left.map((i, k) => [i, right[k]!]) : [];
  const alike = (i: number, j: number) => {
    const [p, q] = [a[left[i]!]!, b[right[j]!]!];
    const same = likeness(p.src, q.src);
    // A block of the same kind in the same place is taken for the same one sooner.
    return same >= ALIKE ? same + (p.kind === q.kind ? 0.1 : 0) : n === 1 && m === 1 && p.kind === q.kind ? ALIKE : 0;
  };
  const w = m + 1;
  const weight = new Float32Array(n * m);
  const best = new Float32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const pair = (weight[i * m + j] = alike(i, j));
      best[i * w + j] = Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!, pair > 0 ? pair + best[(i + 1) * w + j + 1]! : 0);
    }
  }
  const pairs: [number, number][] = [];
  let [i, j] = [0, 0];
  while (i < n && j < m) {
    const pair = weight[i * m + j]!;
    if (pair > 0 && Math.abs(best[i * w + j]! - (pair + best[(i + 1) * w + j + 1]!)) < 1e-4) pairs.push([left[i++]!, right[j++]!]);
    else if (best[(i + 1) * w + j]! >= best[i * w + j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const range = ({ from, to }: Span) => Array.from({ length: to - from }, (_, k) => from + k);

/** The text a stretch exchanges. Blocks for blocks: exactly those. Blocks for nothing: with the space round them, so that what
 * stood on both sides stands as it did. */
function partOf(before: string, after: string, a: readonly TextBlock[], b: readonly TextBlock[], { a: x, b: y }: Stretch): ChangePart {
  const pure = x.from === x.to || y.from === y.to;
  const span = (text: string, blocks: readonly TextBlock[], { from, to }: Span): Span =>
    pure ? { from: blocks[from - 1]?.end ?? 0, to: blocks[to]?.start ?? text.length } : { from: blocks[from]!.start, to: blocks[to - 1]!.end };
  return { beforeBlocks: x, afterBlocks: y, before: span(before, a, x), after: span(after, b, y) };
}

interface Edit extends Span {
  text: string;
}

const LAST_LINE = /[^\n]*$/;
const FIRST_LINE = /^[^\r\n]*/;
const MARKER = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;

/** `text` with some stretches of it replaced. Where that brings two blocks together that never stood so, an empty line goes between
 * them, or they would run into one; `known` is the versions in which they may have stood. */
function replaced(text: string, edits: readonly Edit[], known: readonly string[]): string {
  const eol = detectEol(text === "" ? (known[0] ?? "") : text);
  let out = "";
  let at = 0;
  const join = (next: string) => {
    if (next === "") return;
    if (out !== "") {
      const bare = out.trimEnd();
      const lead = /^\s*\n/.exec(next)?.[0] ?? "";
      const breaks = (out.slice(bare.length) + lead).split("\n").length - 1;
      const rest = next.slice(lead.length);
      if (breaks < 2 && bare !== "" && rest.trim() !== "") {
        const [last, first] = [LAST_LINE.exec(bare)![0], FIRST_LINE.exec(rest)![0]];
        const stood = known.some((one) => one.includes(`${last}${out.slice(bare.length)}${lead}${first}`));
        const need = MARKER.test(last) && MARKER.test(first) ? 1 : 2;
        if (!stood && breaks < need) out += eol.repeat(need - breaks);
      }
    }
    out += next;
  };
  for (const edit of [...edits].sort((p, q) => p.from - q.from || p.to - q.to)) {
    const from = Math.max(edit.from, at);
    join(text.slice(at, from));
    // The space before it went with the edit before: it is not put in twice.
    join(edit.from < at ? edit.text.replace(/^\s*\n/, "") : edit.text);
    at = Math.max(at, edit.to);
  }
  join(text.slice(at));
  return out;
}

/** The new version with only some of its changes: the others are as they were. With all of them, or none, it is one of the two versions itself. */
export function textWith({ before, after, changes }: TextChanges, kept: (change: TextChange) => boolean): string {
  const undone = changes.filter((change) => !kept(change));
  if (undone.length === 0) return after;
  if (undone.length === changes.length) return before;
  return replaced(
    after,
    undone.flatMap((change) => change.parts.map((part) => ({ ...part.after, text: before.slice(part.before.from, part.before.to) }))),
    [after, before],
  );
}

/** The new version with one change taken back. */
export const takenBack = (all: TextChanges, change: TextChange): string => textWith(all, (one) => one !== change);

/** The old version with one change made. */
export function made({ before, after, changes }: TextChanges, change: TextChange): string {
  if (changes.length === 1) return after;
  return replaced(
    before,
    change.parts.map((part) => ({ ...part.before, text: after.slice(part.after.from, part.after.to) })),
    [before, after],
  );
}

/** How many blocks the changes touch: "changed 4 blocks". */
export const blocksTouched = (changes: readonly TextChange[]): number =>
  changes.reduce((sum, { kind, parts }) => sum + (kind === "moved" ? 1 : Math.max(parts[0]!.beforeBlocks.to - parts[0]!.beforeBlocks.from, parts[0]!.afterBlocks.to - parts[0]!.afterBlocks.from)), 0);

/** How many words came and went. A block that only moved counts for nothing. */
export function wordsChanged(before: string, after: string): { added: number; removed: number } {
  const all = textChanges(before, after);
  const sum = { added: 0, removed: 0 };
  for (const { kind, parts } of all.changes) {
    if (kind === "moved") continue;
    const { added, removed } = countWords(before.slice(parts[0]!.before.from, parts[0]!.before.to), after.slice(parts[0]!.after.from, parts[0]!.after.to));
    sum.added += added;
    sum.removed += removed;
  }
  return sum;
}

export interface Joined {
  /** `mine` with what the other side changed elsewhere. */
  text: string;
  /** How many of their changes are to a block that I changed too: they are not in `text`. */
  apart: number;
  /** `mine` with those as well, in the place of what I made of the block. The same as `text` when there are none. */
  theirs: string;
}

/** Puts together two sets of changes to the same text. Everything in `mine` stays: their change to a block I changed too waits. */
export function joined(base: string, mine: string, theirs: string): Joined {
  if (theirs === base || theirs === mine) return { text: mine, apart: 0, theirs: mine };
  if (mine === base) return { text: theirs, apart: 0, theirs };
  const [own, other] = [textChanges(base, mine), textChanges(base, theirs)];
  const { now, whole } = places(own);
  const blocks = own.afterBlocks;
  const go: Edit[] = [];
  const wait: Edit[] = [];
  let apart = 0;
  for (const change of other.changes) {
    const clash = change.parts.some(({ beforeBlocks }) => range(beforeBlocks).some((i) => !whole.has(i)));
    const edits = change.parts.flatMap(({ beforeBlocks, afterBlocks, after }): Edit[] => {
      const words = theirs.slice(after.from, after.to);
      const news = words.trim() === "" ? "" : theirs.slice(other.afterBlocks[afterBlocks.from]!.start, other.afterBlocks[afterBlocks.to - 1]!.end);
      const here = range(beforeBlocks).flatMap((i) => (now[i]! < 0 ? [] : [now[i]!]));
      if (here.length === 0) {
        // New, or in the place of what I took out: before the block that follows, after all I wrote there.
        const next = range({ from: beforeBlocks.to, to: now.length }).find((i) => now[i]! >= 0);
        const after = next === undefined ? blocks.length - 1 : now[next]! - 1;
        const at = blocks[after]?.end ?? 0;
        if (news === "") return [];
        const gap = /^\s*/.exec(words)![0];
        return [{ from: at, to: at, text: after < 0 ? news + gapAfter(theirs, other.afterBlocks, afterBlocks.to - 1) : (gap === "" ? "\n\n" : gap) + news }];
      }
      // Its blocks here, one stretch each: what I wrote between them stays.
      return here.map((k, n) => {
        const block = blocks[k]!;
        if (n === 0 && news !== "") return { from: block.start, to: block.end, text: news };
        return { from: blocks[k - 1]?.end ?? 0, to: k === 0 ? (blocks[1]?.start ?? mine.length) : block.end, text: "" };
      });
    });
    if (clash) apart++;
    (clash ? wait : go).push(...edits);
  }
  const known = [mine, theirs, base];
  return { text: replaced(mine, go, known), apart, theirs: apart === 0 ? replaced(mine, go, known) : replaced(mine, [...go, ...wait], known) };
}

const gapAfter = (text: string, blocks: readonly TextBlock[], k: number) => text.slice(blocks[k]!.end, blocks[k + 1]?.start ?? text.length);

/** Where each block of the old version stands in the new one (-1 when it does not), and which of them are as they were. */
function places({ beforeBlocks, changes }: TextChanges): { now: number[]; whole: Set<number> } {
  const now = new Array<number>(beforeBlocks.length).fill(-1);
  const whole = new Set<number>();
  const parts = changes.flatMap((change) => change.parts).sort((p, q) => p.beforeBlocks.from - q.beforeBlocks.from || p.afterBlocks.from - q.afterBlocks.from);
  let [i, j] = [0, 0];
  for (const { beforeBlocks: x, afterBlocks: y } of [...parts, { beforeBlocks: { from: beforeBlocks.length, to: beforeBlocks.length }, afterBlocks: { from: 0, to: 0 } }]) {
    for (; i < x.from; i++, j++) {
      now[i] = j;
      whole.add(i);
    }
    range(x).forEach((k, n) => void (y.from + n < y.to && (now[k] = y.from + n)));
    i = Math.max(i, x.to);
    j = Math.max(j, y.to);
  }
  // A block I moved is whole, where it stands now.
  for (const { kind, parts: [went, came] } of changes) {
    if (kind !== "moved") continue;
    now[went!.beforeBlocks.from] = came!.afterBlocks.from;
    whole.add(went!.beforeBlocks.from);
  }
  return { now, whole };
}
