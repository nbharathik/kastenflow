// A large paste, handed out a part at a time: a text is cut where its blocks
// are (paste-cuts.ts) and each part read as Markdown, formatted text is handed
// out by its blocks. A list or a table that is too large for one part comes as
// several, of which the later ones go on with the first.

import { Fragment, Slice, type Node } from "@milkdown/kit/prose/model";

import type { Pasted, Rest } from "../markdown/arrivals";
import { loadMarkdown, type MarkdownCodec } from "../markdown/lossless";
import { isList } from "./clipboard/fit";
import { cutsOf, definitionsOf, named, type Cut } from "./paste-cuts";
import { spelling } from "./paste-spell";

export interface Part {
  nodes: Node[];
  /** Its first block is more of the block before it: the next items of a list, the next rows of a table. */
  joins: boolean;
  /** Its blocks with the Markdown they were pasted as; null for formatted text. */
  own: Pasted<Node> | null;
}

export interface Feed {
  /** The first blocks and the last ones: they go in at once, together, and join the line they are pasted in as a short paste does. */
  readonly first: Part;
  readonly last: Part;
  /** How deep the first and the last block join that line, as in a `Slice`. */
  readonly depth: { start: number; end: number };
  /** The next blocks between them, about `size` of them (in characters); null when that was all. */
  next(size: number): Part | null;
  /** How many of the blocks handed out last can only be written together with what is still to come: one that is not complete, and
   * the lists right before it. */
  readonly open: number;
  /** The Markdown of what is still to come, from the first block that is not complete on. */
  rest(): Rest<Node>[];
  /** Writes some of that ahead, so that `rest` has it at once; false when there is no more to write. */
  spell(): boolean;
  /** All that is still to come, read at once: nothing of it is handed out by this. */
  left(): Part[];
  /** Its blocks are known only once they are read: `rest` is the text as it was pasted, without them. */
  readonly unread: boolean;
}

/** Lines of one paragraph are parted only when no block ends within this many times the size asked for, and a last block larger than
 * that does not go in at once. */
const STRETCH = 4;
/** A part that goes on with a list or a table is at least this share of what is there of it already. The window lays all of such a
 * block out again for every part, so parts of one size would take the longer the more there is of it. */
const SHARE = 1 / 30;

/** `pasted`, a long text, read as Markdown. `empty` makes the paragraph the caret is left in when the text does not end in one that is short. */
export function textFeed(codec: MarkdownCodec<Node>, pasted: string, empty: () => Node, size: number): Feed | null {
  const text = pasted.replace(/\r\n?/g, "\n");
  const cuts = cutsOf(text);
  const definitions = definitionsOf(text);
  const read = (from: number, to: number) => {
    const part = text.slice(from, to);
    const { nodes, snapshot } = loadMarkdown(codec, part, named(part, definitions));
    return { nodes, units: snapshot.units, context: snapshot.context, tail: snapshot.tail };
  };

  let k = 0;
  /** The next cut to make for a part of about `size` from `from`; the end when there is none. */
  const cutAfter = (from: number, size: number): Cut => {
    const end: Cut = { at: text.length, kind: "block" };
    while (k < cuts.length && cuts[k]!.at < from + size) k++;
    const near = cuts[k] ?? end;
    if (near.kind !== "line") return near;
    for (let i = k; i < cuts.length && cuts[i]!.at < from + size * STRETCH; i++) if (cuts[i]!.kind !== "line") return cuts[i]!;
    return near;
  };

  let cut = cutAfter(0, size);
  let first = read(0, cut.at);
  // Definitions and the like show nothing: the first part has a block that does.
  while (first.nodes.length === 0 && cut.at < text.length) first = read(0, (cut = cutAfter(cut.at, size)).at);
  if (first.nodes.length === 0 || cut.at >= text.length) return null;

  let end = text.length;
  let last: ReturnType<typeof read> | null = null;
  for (let i = cuts.length - 1; i >= 0 && cuts[i]!.at >= cut.at && text.length - cuts[i]!.at < size * STRETCH && !last; i--) {
    if (cuts[i]!.kind !== "block") continue;
    const tail = read(cuts[i]!.at, text.length);
    if (tail.nodes.length > 0) [last, end] = [tail, cuts[i]!.at];
  }
  const lastNodes = last?.nodes ?? [empty()];
  const { openStart: start, openEnd } = Slice.maxOpen(Fragment.from([...first.nodes, ...lastNodes]));

  let { at, kind } = cut;
  let gap = first.tail;
  /** Where the part begins that has the start of the block the next one goes on with. */
  let began = 0;
  return {
    first: { nodes: first.nodes, joins: false, own: first },
    last: { nodes: lastNodes, joins: false, own: last },
    depth: { start, end: openEnd },
    open: 0,
    next(size) {
      if (at >= end) return null;
      const joins = kind === "item";
      const to = cutAfter(at, joins ? Math.max(size, (at - began) * SHARE) : size);
      if (!joins) began = at;
      const part = read(at, Math.min(to.at, end));
      const units = part.units.map((u, i) => (i === 0 ? { ...u, gap: gap + u.gap } : u));
      gap = part.tail;
      ({ at, kind } = to);
      return { nodes: part.nodes, joins, own: { units, context: part.context } };
    },
    rest: () => (at >= end ? [] : [{ gap, src: text.slice(at, end).trimEnd(), joins: kind === "item", nodes: [] }]),
    spell: () => false,
    left() {
      const { nodes } = at >= end ? { nodes: [] } : read(at, end);
      return nodes.length > 0 ? [{ nodes, joins: kind === "item", own: null }] : [];
    },
    unread: true,
  };
}

/** Blocks that are handed out by what is in them when they are large. */
const DIVIDED = new Set(["bullet_list", "ordered_list", "table", "blockquote"]);

/** What a block costs to draw, told in characters: each block in it is about as much work as a line of text. */
export function weightOf(node: Node): number {
  let blocks = 1;
  node.descendants((child) => void (child.isBlock && blocks++));
  return node.nodeSize + blocks * 60;
}

/** `slice`, long formatted text as the editor read it, by its blocks. */
export function sliceFeed(codec: MarkdownCodec<Node>, slice: Slice, empty: () => Node, size: number): Feed | null {
  const nodes: Node[] = [];
  slice.content.forEach((node) => void nodes.push(node));
  const weights = nodes.map(weightOf);
  const small = (i: number) => weights[i]! < size * STRETCH || !DIVIDED.has(nodes[i]!.type.name);
  const list = (i: number) => isList(nodes[i]);

  // Two lists one after the other are written as two only when they are written together, so nothing is cut between them.
  let end = nodes.length;
  const last = end > 1 && weights[end - 1]! < size * STRETCH && !(list(end - 1) && list(end - 2)) ? nodes[--end]! : null;
  const written = spelling(codec, nodes, end, weightOf, size);
  let i = 0;
  /** How many children of the large block `nodes[i]` are handed out, and their weight. */
  let inside = 0;
  let handed = 0;
  const next = (asked: number): Part | null => {
    if (i >= end) return null;
    const joins = inside > 0;
    const size = Math.max(asked, handed * SHARE);
    const out: Node[] = [];
    let weight = 0;
    while (i < end && (weight < size || (out.length > 0 && inside === 0 && list(i) && list(i - 1)))) {
      const node = nodes[i]!;
      if (inside === 0 && small(i)) {
        out.push(node);
        weight += weights[i++]!;
        continue;
      }
      const children: Node[] = [];
      // A table has a row under its header from the start.
      while (inside < node.childCount && (weight < size || (!joins && children.length < 2))) {
        const child = node.child(inside++);
        const heavy = weightOf(child);
        children.push(child);
        weight += heavy;
        handed += heavy;
      }
      out.push(node.copy(Fragment.from(children)));
      if (inside < node.childCount) break;
      inside = handed = 0;
      // Its end is a part of its own, so that the note is told of a large block by itself.
      if (!list(i++) || !list(i)) break;
    }
    return { nodes: out, joins, own: null };
  };

  const first = next(size);
  if (!first || i >= end) return null;
  return {
    first,
    last: { nodes: [last ?? empty()], joins: false, own: null },
    depth: { start: slice.openStart, end: last ? slice.openEnd : 1 },
    next,
    get open() {
      if (inside === 0) return 0;
      let from = i;
      while (list(from) && list(from - 1)) from--;
      return i - from + 1;
    },
    rest: () => (i >= end ? [] : written.runs(i).map(({ from, to, src }) => ({ gap: "", src, joins: false, nodes: nodes.slice(from, to) }))),
    spell: () => written.more(i),
    left() {
      if (i >= end) return [];
      const part = inside > 0 ? nodes[i]! : null;
      const more: Part[] = part ? [{ nodes: [part.copy(Fragment.from(part.content.content.slice(inside)))], joins: true, own: null }] : [];
      const others = nodes.slice(part ? i + 1 : i, end);
      return others.length > 0 ? [...more, { nodes: others, joins: false, own: null }] : more;
    },
    unread: false,
  };
}
