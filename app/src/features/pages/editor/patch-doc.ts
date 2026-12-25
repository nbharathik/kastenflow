// Turns the document of an open editor into another version of the same page
// by touching only what differs: blocks that are the same keep their place in
// the window, and in a block that changed only the words that changed go. So
// the caret, the selection and the undo history go on.

import type { Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";

import { alignSequences } from "../markdown/align";
import { isBlankNode } from "./milkdown-codec";

/** Attributes the editor works out by itself: they say nothing about the page. */
const DERIVED: Readonly<Record<string, readonly string[]>> = { heading: ["id"], list_item: ["label"] };
/** Past this many comparisons, blocks that changed are paired by their order alone. */
const MAX_PAIR_WORK = 2_500;
/** Longer text than this is replaced from its first change to its last. */
const MAX_WORDS = 3_000;

function sameAttrs(a: Node, b: Node): boolean {
  const derived = DERIVED[a.type.name] ?? [];
  return Object.keys(a.attrs).every((key) => derived.includes(key) || JSON.stringify(a.attrs[key]) === JSON.stringify(b.attrs[key]));
}

const sameMarks = (a: Node, b: Node) => a.marks.length === b.marks.length && a.marks.every((mark, i) => mark.eq(b.marks[i]!));

/** A line without the space it ends in. Markdown has no such space, but the person may have just typed it, before the next word. */
function withoutLastSpace(line: Node): Node {
  const last = line.lastChild;
  if (!line.inlineContent || line.type.spec.code || !last?.isText) return line;
  const spaces = last.text!.length - last.text!.trimEnd().length;
  return spaces === 0 ? line : line.cut(0, line.content.size - spaces);
}

/** Whether two nodes say the same, whatever the editor added to one of them. */
export function sameNode(one: Node, other: Node): boolean {
  if (one === other) return true;
  const [a, b] = [withoutLastSpace(one), withoutLastSpace(other)];
  if (a.type !== b.type || a.childCount !== b.childCount || a.text !== b.text || !sameAttrs(a, b) || !sameMarks(a, b)) return false;
  for (let i = 0; i < a.childCount; i++) if (!sameNode(a.child(i), b.child(i))) return false;
  return true;
}

const childrenOf = (node: Node): Node[] => Array.from({ length: node.childCount }, (_, i) => node.child(i));

/** Whether two blocks of one type share enough words to be one block that was changed. */
function alike(a: Node, b: Node): boolean {
  if (a.type !== b.type) return false;
  const [one, other] = [a.textContent, b.textContent].map((text) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []));
  if (one!.size === 0 || other!.size === 0) return one!.size === other!.size;
  let shared = 0;
  for (const word of one!) if (other!.has(word)) shared++;
  return shared / Math.max(one!.size, other!.size) > 0.35;
}

/** Which of `now` each of `was` became, by number; -1 when it went. In order. */
function pairs(was: readonly Node[], now: readonly Node[]): number[] {
  if (was.length === now.length && was.every((node, i) => node.type === now[i]!.type)) return was.map((_, i) => i);
  if (was.length * now.length > MAX_PAIR_WORK) return was.map((_, i) => (i < now.length ? i : -1));
  return alignSequences(was, now, alike);
}

/** A stretch of text or one inline thing, to compare two lines by. */
interface Token {
  from: number;
  to: number;
  key: string;
}

function tokensOf(block: Node): Token[] {
  const out: Token[] = [];
  block.forEach((child, offset) => {
    const marks = child.marks.map((mark) => mark.type.name + JSON.stringify(mark.attrs)).join();
    if (!child.isText) {
      out.push({ from: offset, to: offset + child.nodeSize, key: `${child.type.name}${JSON.stringify(child.attrs)}${JSON.stringify(child.content.toJSON())}${marks}` });
      return;
    }
    for (const { 0: word, index } of child.text!.matchAll(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu)) {
      out.push({ from: offset + index, to: offset + index + word.length, key: `${word}\u0000${marks}` });
    }
  });
  return out;
}

/** The words of a line that differ, each stretch by itself. */
function patchLine(tr: Transaction, start: number, was: Node, now: Node): void {
  const [a, b] = [tokensOf(was), tokensOf(now)];
  if (a.length + b.length > MAX_WORDS) {
    tr.replaceWith(start, start + was.content.size, now.content);
    return;
  }
  const match = alignSequences(a, b, (x, y) => x.key === y.key);
  // From the end, so that what comes before keeps its place.
  let [endA, endB] = [a.length, b.length];
  for (let i = a.length - 1; i >= -1; i--) {
    const j = i < 0 ? -1 : match[i]!;
    if (i >= 0 && j < 0) continue;
    if (i + 1 < endA || j + 1 < endB) {
      const at = i < 0 ? 0 : a[i]!.to;
      const to = endA > i + 1 ? a[endA - 1]!.to : at;
      const from = j < 0 ? 0 : b[j]!.to;
      const until = endB > j + 1 ? b[endB - 1]!.to : from;
      tr.replaceWith(start + at, start + to, now.content.cut(from, until));
    }
    [endA, endB] = [i, j];
  }
}

function patchNode(tr: Transaction, pos: number, was: Node, now: Node): void {
  if (sameNode(was, now)) return;
  if (was.type !== now.type || was.isLeaf || was.isAtom || !sameMarks(was, now)) {
    tr.replaceWith(pos, pos + was.nodeSize, now);
    return;
  }
  if (was.inlineContent) patchLine(tr, pos + 1, withoutLastSpace(was), now);
  else patchChildren(tr, pos + 1, childrenOf(was), childrenOf(now));
  if (!sameAttrs(was, now)) tr.setNodeMarkup(pos, undefined, now.attrs, now.marks);
}

/** `loose`: an empty line among the old ones is the person's, who may be about to write in it. It is not in the file, and stays. */
function patchChildren(tr: Transaction, start: number, was: readonly Node[], now: readonly Node[], loose = false): void {
  const at: number[] = [];
  let pos = start;
  for (const node of was) {
    at.push(pos);
    pos += node.nodeSize;
  }
  const end = (i: number) => (i < 0 ? start : at[i]! + was[i]!.nodeSize);
  const match = alignSequences(was, now, sameNode);
  const hole = (a: number, b: number, c: number, d: number) => {
    const olds: number[] = [];
    for (let i = a; i < b; i++) if (!loose || !isBlankNode(was[i]!)) olds.push(i);
    const news = now.slice(c, d);
    const pair = pairs(olds.map((i) => was[i]!), news);
    let next = news.length;
    for (let k = olds.length - 1; k >= 0; k--) {
      const i = olds[k]!;
      const j = pair[k]!;
      if (j < 0) {
        // The last new ones come after what they follow, and before what goes: the next one kept says where.
        tr.delete(at[i]!, end(i));
        continue;
      }
      if (j + 1 < next) tr.insert(end(i), news.slice(j + 1, next));
      patchNode(tr, at[i]!, was[i]!, news[j]!);
      next = j;
    }
    if (next > 0) tr.insert(end(a - 1), news.slice(0, next));
  };
  let [b, d] = [was.length, now.length];
  for (let i = was.length - 1; i >= -1; i--) {
    const j = i < 0 ? -1 : match[i]!;
    if (i >= 0 && j < 0) continue;
    if (i + 1 < b || j + 1 < d) hole(i + 1, b, j + 1, d);
    [b, d] = [i, j];
  }
}

const shownIn = (nodes: readonly Node[]) => nodes.filter((node) => !isBlankNode(node));

/** Whether the document has these blocks, empty lines aside. */
function has(doc: Node, now: readonly Node[]): boolean {
  const shown = shownIn(childrenOf(doc));
  return shown.length === now.length && shown.every((node, i) => sameNode(node, now[i]!));
}

/** Makes the blocks of `tr` those of `now`. False when it could not: then `tr` is of no use. */
export function patchDoc(tr: Transaction, now: readonly Node[]): boolean {
  try {
    patchChildren(tr, 0, childrenOf(tr.doc), now, true);
    return has(tr.doc, now);
  } catch {
    // A block the schema would not take in pieces: the caller has another way.
    return false;
  }
}

/** The stretches of `tr`'s document that are new in it. */
export function freshRanges(tr: Transaction): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  tr.mapping.maps.forEach((map, i) => {
    const later = tr.mapping.slice(i + 1);
    map.forEach((_from, _to, from, to) => {
      const range = { from: later.map(from, 1), to: later.map(to, -1) };
      if (range.to > range.from) out.push(range);
    });
  });
  return out.sort((a, b) => a.from - b.from);
}
