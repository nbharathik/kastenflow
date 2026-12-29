// Finding in a page what a slide took from it: the same blocks if they still are there (the nearest to where they were, when the page says
// the same twice), else the block of the same kind that says nearly the same, near the same place. Pure: the page's words in, an answer out.

import { pageSections } from "@kasten-slides/wasm";
import type { PageSource } from "@kasten-slides/wasm";

import { type Part, partsOf } from "./parts.ts";

export interface Found {
  /** `same`: the page says what the slide was made from. `changed`: `markdown` is what it says now. `missing`: nothing in it is like it. */
  state: "same" | "changed" | "missing";
  markdown: string;
  /** Which block of the page the first of them is, and whether they are a part of a list, a table or a paragraph. */
  at: number | null;
  part: boolean;
}

/** How alike two blocks have to be to be the same one with other words. */
const ALIKE = 0.4;
/** How much standing where it stood says for a block, and how much each place further away says against it. */
const HERE = 0.15;
const FURTHER = 0.01;

const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** How alike two texts are, 0 to 1: the share of their words that they have in common. */
export function alike(a: string, b: string): number {
  const [left, right] = [wordsIn(a), wordsIn(b)];
  if (left.length + right.length === 0) return a.trim() === b.trim() ? 1 : 0;
  const counts = new Map<string, number>();
  for (const word of left) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of right) {
    const count = counts.get(word) ?? 0;
    if (count > 0) {
      shared += 1;
      counts.set(word, count - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

interface Hit {
  markdown: string;
  at: number;
  /** The page's part it is in, which no other block is looked for in. */
  in: Part;
  part: boolean;
}

const nearest = <T extends { at: number }>(all: readonly T[], at: number): T | undefined => all.reduce<T | undefined>((best, one) => (best === undefined || Math.abs(one.at - at) < Math.abs(best.at - at) ? one : best), undefined);

const squeezed = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Where the pieces of `old` stand together, unchanged, in `part`; or its words in the middle of a paragraph. */
function inside(old: Part, part: Part): Hit | undefined {
  const count = old.pieces.length;
  if (count > 0 && part.pieces.length > count) {
    for (let from = 0; from + count <= part.pieces.length; from++) {
      if (old.pieces.every((piece, i) => piece === part.pieces[from + i])) return { markdown: old.markdown, at: part.at + (part.type === "list" ? from : 0), in: part, part: true };
    }
  }
  // Words picked in the middle of a line are a paragraph on their own, whatever they were picked in.
  if (old.type === "paragraph" && old.words.trim() && part.type !== "code" && squeezed(part.words) !== squeezed(old.words) && squeezed(part.words).includes(squeezed(old.words))) return { markdown: old.markdown, at: part.at, in: part, part: true };
  return undefined;
}

const wordsOfPiece = (piece: string): string => piece.replace(/"(?:type|t|level|ordered|checked|runs|item|link)"/g, " ");

/** The pieces of `part` that `old`, a part of it once, is now: from the first that is like one of its own to the last. */
function piecesLike(old: Part, part: Part): Hit | undefined {
  let [first, last] = [-1, -1];
  let from = 0;
  for (const piece of old.pieces) {
    const rest = part.pieces.slice(from);
    let at = rest.indexOf(piece);
    if (at < 0) {
      const scores = rest.map((one) => alike(wordsOfPiece(piece), wordsOfPiece(one)));
      const best = Math.max(0, ...scores);
      at = best >= ALIKE ? scores.indexOf(best) : -1;
    }
    if (at < 0) continue;
    if (first < 0) first = from + at;
    last = from + at;
    from = last + 1;
  }
  return first < 0 ? undefined : { markdown: part.cut(first, last + 1), at: part.at + (part.type === "list" ? first : 0), in: part, part: true };
}

/** The one of `parts` that `old` is now, though it does not say the same. */
function likest(old: Part, parts: readonly Part[], at: number, wasPart: boolean): Hit | undefined {
  let best: { score: number; hit: Hit } | undefined;
  for (const part of parts) {
    if (part.type !== old.type) continue;
    const hit = wasPart && old.pieces.length > 0 && part.pieces.length > 0 ? piecesLike(old, part) : { markdown: part.markdown, at: part.at, in: part, part: false };
    if (!hit) continue;
    const away = Math.abs(hit.at - at);
    const words = alike(old.words, hit.part ? (partsOf(hit.markdown)[0]?.words ?? "") : part.words);
    if (words === 0) continue;
    const score = words + (away === 0 ? HERE : 0) - Math.min(HERE, away * FURTHER);
    if (score >= ALIKE && (best === undefined || score > best.score)) best = { score, hit };
  }
  return best?.hit;
}

/** Finds in the page's `body` the blocks that `markdown` was. `at` is where they were, `part` whether they were a part of something longer. */
export function findBlocks(body: string, markdown: string, at: number | null = null, part = false): Found {
  const parts = partsOf(body);
  const olds = partsOf(markdown);
  const start = at ?? 0;
  const before = olds[0]?.at ?? 0;
  const free = new Set(parts);
  const hits: (Hit | undefined)[] = olds.map(() => undefined);
  // First what still says the same, so that none of it is taken for something that changed. What was found last says where the next is looked for.
  let moved = 0;
  olds.forEach((old, i) => {
    const place = start + old.at - before + moved;
    const here = [...free];
    const whole = nearest(here.filter((one) => one.key === old.key), place);
    const hit = whole ? { markdown: old.markdown, at: whole.at, in: whole, part: false } : part || at === null ? nearest(here.flatMap((one) => inside(old, one) ?? []), place) : undefined;
    if (!hit) return;
    hits[i] = hit;
    free.delete(hit.in);
    if (at !== null) moved += hit.at - place;
  });
  const same = hits.every((hit) => hit !== undefined);
  olds.forEach((old, i) => {
    if (hits[i]) return;
    const hit = likest(old, [...free], start + old.at - before, part);
    if (!hit) return;
    hits[i] = hit;
    free.delete(hit.in);
  });
  const found = hits.flatMap((hit) => hit ?? []);
  const [first] = found;
  if (!first) return { state: "missing", markdown: "", at: null, part };
  return { state: same ? "same" : "changed", markdown: same ? markdown : found.map((hit) => hit.markdown).join("\n\n"), at: first.at, part: found.some((hit) => hit.part) };
}

/** What a slide keeps of where some blocks stand in their page, so that they are found again: null when the page does not hold them. */
export function placeOf(body: string, markdown: string): Pick<PageSource, "at" | "part" | "section"> | null {
  const found = findBlocks(body, markdown);
  if (found.state !== "same" || found.at === null) return null;
  const heading = sectionAt(body, found.at);
  return { at: found.at, ...(found.part ? { part: true } : {}), ...(heading ? { section: heading } : {}) };
}

/** The heading that the block at `at` stands under. */
export function sectionAt(body: string, at: number): string | null {
  const line = partsOf(body).findLast((part) => part.at <= at)?.line ?? 0;
  return pageSections(body).findLast((section) => section.line <= line)?.heading ?? null;
}

/** What a slide's element was made from, looked for in the page as it is now. */
export const findSource = (body: string, source: PageSource): Found => findBlocks(body, source.markdown ?? "", source.at ?? null, source.part === true);
