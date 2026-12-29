// Where the blocks of a page's text stand in the editor that shows it: the
// node of each, or the item of a list. Told from the text's lines alone when
// that is sure, which is quick on a page of thousands of blocks, and from the
// editor's own reading of the text otherwise.

import type { Node } from "@milkdown/kit/prose/model";

import { isBlankNode } from "../pages/editor/milkdown-codec";
import type { MarkdownCodec } from "../pages/markdown/lossless";
import { loadMarkdown } from "../pages/markdown/lossless";
import type { BlockKind, TextBlock } from "./blocks";

export interface Place {
  /** What shows the block; null for one that shows as nothing (the address a link refers to). */
  node: Node | null;
  from: number;
  to: number;
  /** The list it is an item of. */
  list: { node: Node; pos: number } | null;
}

interface Top {
  node: Node;
  pos: number;
}

const LISTS = new Set(["bullet_list", "ordered_list"]);
export const isList = (node: Node) => LISTS.has(node.type.name);

/** What a block of a kind can show as, where that is sure. */
const SHOWS: Partial<Record<BlockKind, readonly string[]>> = { heading: ["heading"], table: ["table"], columns: ["columns"], rule: ["hr"], code: ["code_block", "math_block"] };
/** The address a link refers to, `[name]: https://…`: it stands on the page and is not shown. */
export const DEFINITION = /^ {0,3}\[[^\]]+\]:/;

/** Whether `node` can be what `src` shows: its first word is in it. */
function says(node: Node, src: string): boolean {
  let word: string | undefined;
  node.descendants((child) => {
    if (word === undefined && child.isText) word = /[\p{L}\p{N}]+/u.exec(child.text!)?.[0];
    return word === undefined;
  });
  return word === undefined || src.includes(word);
}

/** The place of every block of `text`, or null when the page shows something else. */
export function placesIn(doc: Node, text: string, blocks: readonly TextBlock[], codec: MarkdownCodec<Node>): Place[] | null {
  const tops: Top[] = [];
  doc.forEach((node, pos) => void (isBlankNode(node) || tops.push({ node, pos })));
  return byLines(tops, blocks) ?? byReading(tops, text, blocks, codec);
}

const placeOf = ({ node, pos }: Top): Place => ({ node, from: pos, to: pos + node.nodeSize, list: null });
const nothingAt = (pos: number): Place => ({ node: null, from: pos, to: pos, list: null });

/** The items of a list, one place each. */
function itemsOf(list: Top): Place[] {
  const items: Place[] = [];
  list.node.forEach((node, offset) => {
    const from = list.pos + 1 + offset;
    items.push({ node, from, to: from + node.nodeSize, list });
  });
  return items;
}

/** This many blocks may say something else than the text: the page can be a few letters ahead of it. */
const AHEAD = 2;

function byLines(tops: readonly Top[], blocks: readonly TextBlock[]): Place[] | null {
  const places: Place[] = [];
  let [at, item] = [0, 0];
  let items: Place[] = [];
  let other = 0;
  for (const { kind, src } of blocks) {
    const top = tops[at];
    if (kind === "item") {
      if (!top || !isList(top.node)) return null;
      if (item === 0) items = itemsOf(top);
      const place = items[item++];
      if (!place || (!says(place.node!, src) && ++other > AHEAD)) return null;
      places.push(place);
      if (item === items.length) [at, item] = [at + 1, 0];
      continue;
    }
    if (item > 0) return null;
    if (kind === "paragraph" && DEFINITION.test(src) && !src.startsWith("[^")) {
      places.push(nothingAt(places.at(-1)?.to ?? 0));
      continue;
    }
    if (!top || isList(top.node) || (SHOWS[kind] && !SHOWS[kind].includes(top.node.type.name))) return null;
    if (!says(top.node, src) && ++other > AHEAD) return null;
    places.push(placeOf(top));
    at++;
  }
  return at === tops.length && item === 0 ? places : null;
}

function byReading(tops: readonly Top[], text: string, blocks: readonly TextBlock[], codec: MarkdownCodec<Node>): Place[] | null {
  const { units } = loadMarkdown(codec, text).snapshot;
  if (units.reduce((sum, unit) => sum + unit.nodes.length, 0) !== tops.length) return null;
  const places: Place[] = [];
  let [k, pos, at] = [0, 0, 0];
  for (const { gap, src, nodes } of units) {
    const start = pos + gap.length;
    pos = start + src.length;
    const own = tops.slice(at, at + nodes.length);
    at += nodes.length;
    if (own.some((top, i) => top.node.type !== nodes[i]!.type)) return null;
    const from = k;
    while (k < blocks.length && blocks[k]!.start < pos) k++;
    const inside = blocks.slice(from, k);
    const items = own.length === 1 && isList(own[0]!.node) ? itemsOf(own[0]!) : [];
    if (own.length === 0) inside.forEach(() => void places.push(nothingAt(places.at(-1)?.to ?? 0)));
    else if (items.length === inside.length && inside.every((block) => block.kind === "item")) places.push(...items);
    // The lines tell more or fewer blocks than the page has here: each of them is all of it.
    else inside.forEach(() => void places.push({ ...placeOf(own[0]!), to: own.at(-1)!.pos + own.at(-1)!.node.nodeSize }));
  }
  return at === tops.length && k === blocks.length ? places : null;
}

/** Where to put what stands before block `k` and is not on the page; `list` is the kind of list an item is of. */
export function gapAt(places: readonly Place[], k: number, list: Node | null): number {
  const [before, after] = [places[k - 1], places[k]];
  if (list) {
    if (before?.list?.node.type === list.type) return before.to;
    if (after?.list?.node.type === list.type) return after.from;
  } else if (before?.list && before.list === after?.list) return before.to;
  if (before) return before.list ? before.list.pos + before.list.node.nodeSize : before.to;
  return after ? (after.list?.pos ?? after.from) : 0;
}
