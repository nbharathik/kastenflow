// What a page's file says now, put into the page that is open: only what
// differs is changed, down to the words of a line, so the caret, the page's undo
// and the keys being pressed stay where they are. What is on the page and not in
// any file (an empty line, a space at the end of one) stays too. The page is
// drawn anew by nobody: a letter typed while an agent writes in the page would
// have no text to go to.

import { Fragment, Slice, type Node } from "@milkdown/kit/prose/model";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { ReplaceStep } from "@milkdown/kit/prose/transform";

import { alignSequences } from "../markdown/align";
import { isBlank, type MarkdownCodec } from "../markdown/codec";
import { sameContent } from "./content";

/** Another run of nodes in place of what stands from `from` to `to`, or other attributes for the node at `from`. */
type Op = { from: number; to: number; put: Fragment } | { from: number; as: Node };

/** A block on the page: where it starts, and what it says as a file does (without what a file cannot say). */
interface Mine {
  node: Node;
  at: number;
  said: Node;
}
interface Theirs {
  node: Node;
}

const end = (mine: Mine) => mine.at + mine.node.nodeSize;
const says = (a: Node, b: Node) => a.eq(b) || sameContent([a], [b]);

/** Whether a child is an empty line, which no file has. The first line of an item is the item's own. */
const isEmptyLine = (kid: Node, parent: Node, index: number) =>
  kid.type.name === "paragraph" && kid.childCount === 0 && parent.childCount > 1 && !(parent.type.name === "list_item" && index === 0);

function kidsOf(parent: Node): { node: Node; offset: number }[] {
  const kids: { node: Node; offset: number }[] = [];
  parent.forEach((node, offset, index) => void (isEmptyLine(node, parent, index) || kids.push({ node, offset })));
  return kids;
}

/** Whether two blocks are likely one and the same, changed: of one kind, with half of the shorter one's text the same at its ends. */
function alike(a: Node, b: Node): boolean {
  if (a.type !== b.type) return false;
  const [x, y] = [a.textContent, b.textContent];
  const least = Math.min(x.length, y.length);
  let same = 0;
  while (same < least && x[same] === y[same]) same++;
  let tail = 0;
  while (tail < least - same && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  return (same + tail) * 2 >= least;
}

/** One piece of a line: a word, the space between two, or something that is not text. */
interface Piece {
  is: Node;
  from: number;
  to: number;
}

function piecesOf(line: Node): Piece[] {
  const pieces: Piece[] = [];
  line.forEach((node, offset) => {
    if (!node.isText) return void pieces.push({ is: node, from: offset, to: offset + node.nodeSize });
    let at = 0;
    for (const word of node.text!.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []) {
      pieces.push({ is: node.cut(at, at + word.length), from: offset + at, to: offset + at + word.length });
      at += word.length;
    }
  });
  return pieces;
}

/** Where `at`, a place between the pieces of what a line says, is in the line as it stands on the page. */
function placeIn(said: readonly Piece[], mine: readonly Piece[], match: readonly number[], at: number, before: boolean): number {
  if (before) {
    for (let k = at - 1; k >= 0; k--) if (match[k]! >= 0) return mine[match[k]!]!.to;
    return 0;
  }
  for (let k = at; k < said.length; k++) if (match[k]! >= 0) return mine[match[k]!]!.from;
  return mine.at(-1)?.to ?? 0;
}

const samePiece = (a: Piece, b: Piece) => a.is.eq(b.is);

/** The changes that make a line of the page say what the file says there. */
function lineOps(ops: Op[], { node, at, said }: Mine, theirs: Node): void {
  const [was, now] = [piecesOf(said), piecesOf(theirs)];
  const match = alignSequences(was, now, samePiece);
  const mine = said.eq(node) ? was : piecesOf(node);
  const here = mine === was ? was.map((_, i) => i) : alignSequences(was, mine, samePiece);
  let [i, j] = [0, 0];
  for (let k = 0; k <= was.length; k++) {
    const to = k === was.length ? now.length : match[k]!;
    if (to < 0) continue;
    if (k > i || to > j) {
      const from = placeIn(was, mine, here, i, true);
      const put = to > j ? theirs.content.cut(now[j]!.from, now[to - 1]!.to) : Fragment.empty;
      ops.push({ from: at + 1 + from, to: at + 1 + (k > i ? Math.max(from, placeIn(was, mine, here, k, false)) : from), put });
    }
    [i, j] = [k + 1, to + 1];
  }
}

/** The changes that make a block say what `theirs`, the same block in the file, says. */
function blockOps(ops: Op[], mine: Mine, theirs: Node, caret: number): void {
  const { node, at, said } = mine;
  if (node.isLeaf || node.isAtom) return void ops.push({ from: at, to: end(mine), put: Fragment.from(theirs) });
  if (!said.sameMarkup(theirs)) ops.push({ from: at, as: theirs });
  if (node.isTextblock) return lineOps(ops, mine, theirs);
  const [kids, spoken] = [kidsOf(node), kidsOf(said)];
  const paired = kids.length === spoken.length;
  runOps(
    ops,
    kids.map((kid, i) => ({ node: kid.node, at: at + 1 + kid.offset, said: paired ? spoken[i]!.node : kid.node })),
    kidsOf(theirs),
    { from: at + 1, to: end(mine) - 1, caret },
  );
}

/** The changes that make a run of blocks, all there is from `from` to `to`, say what `theirs` says. */
function runOps(ops: Op[], mine: readonly Mine[], theirs: readonly Theirs[], room: { from: number; to: number; caret: number }): void {
  const paired = (hole: readonly Mine[], others: readonly Theirs[], start: number, stop: number) => {
    if (hole.length === 0 && others.length === 0) return;
    const one = hole.length === 1 && others.length === 1 && hole[0]!.node.type === others[0]!.node.type;
    const match = one ? [0] : alignSequences<Mine | Theirs>(hole, others, (a, b) => alike((a as Mine).said, b.node));
    each(match, others.length, (i, k, j, to) => {
      const [gone, come] = [hole.slice(i, k), others.slice(j, to).map((o) => o.node)];
      if (come.length === 0) return void gone.forEach((block) => ops.push({ from: block.at, to: end(block), put: Fragment.empty }));
      if (gone.length > 0) return void ops.push({ from: gone[0]!.at, to: end(gone.at(-1)!), put: Fragment.from(come) });
      // Under the empty line somebody is about to write in, which stays under what it was made after.
      const [before, after] = [i > 0 ? end(hole[i - 1]!) : start, hole[k]?.at ?? stop];
      const at = room.caret > before && room.caret < after ? after : before;
      ops.push({ from: at, to: at, put: Fragment.from(come) });
    });
    match.forEach((to, i) => to >= 0 && blockOps(ops, hole[i]!, others[to]!.node, room.caret));
  };
  const match = alignSequences<Mine | Theirs>(mine, theirs, (a, b) => (a as Mine).node.eq(b.node) || says((a as Mine).said, b.node));
  each(match, theirs.length, (i, k, j, to) => paired(mine.slice(i, k), theirs.slice(j, to), i > 0 ? end(mine[i - 1]!) : room.from, mine[k]?.at ?? room.to));
}

/** Calls `hole` for what lies between the pairs of `match`: from `i` to `k` on this side, from `j` to `to` on the other, where there is any. */
function each(match: readonly number[], others: number, hole: (i: number, k: number, j: number, to: number) => void): void {
  let [i, j] = [0, 0];
  for (let k = 0; k <= match.length; k++) {
    const to = k === match.length ? others : match[k]!;
    if (to < 0) continue;
    if (k > i || to > j) hole(i, k, j, to);
    [i, j] = [k + 1, to + 1];
  }
}

const inserts = (op: Op) => "put" in op && op.from === op.to;

/** The blocks of a page, without its empty lines. */
export const shownBlocks = (codec: MarkdownCodec<Node>, doc: Node): Node[] => {
  const blocks: Node[] = [];
  doc.forEach((node) => void (isBlank(codec, node) || blocks.push(node)));
  return blocks;
};

/** The change that makes the page say what `theirs`, the blocks of its file, says; null when it cannot be made piece by piece.
 * `caret` is where somebody is writing, null when nobody is. */
export function takeIn(state: EditorState, codec: MarkdownCodec<Node>, theirs: readonly Node[], caret: number | null): Transaction | null {
  const { doc } = state;
  /** What a block of the page says once it is written and read again. */
  const said = (node: Node): Node => {
    const back = codec.parse(codec.serialize([node])).filter((n) => !isBlank(codec, n));
    return back.length === 1 ? back[0]! : node;
  };
  const mine: Mine[] = [];
  doc.forEach((node, at) => {
    if (isBlank(codec, node)) return;
    let read: Node | null = null;
    mine.push({
      node,
      at,
      get said() {
        return (read ??= said(node));
      },
    });
  });
  const ops: Op[] = [];
  const tr = state.tr;
  try {
    if (theirs.length === 0) return mine.length > 0 ? tr.replaceWith(0, doc.content.size, state.schema.nodes.paragraph!.create()) : tr;
    // The empty line that an empty page is.
    if (mine.length === 0 && caret === null) return tr.replaceWith(0, doc.content.size, theirs);
    runOps(ops, mine, theirs.map((node) => ({ node })), { from: 0, to: doc.content.size, caret: caret ?? -1 });
    // From the end, so that what comes before stays where it is; a block goes in before another once that one is as it should be.
    ops.sort((a, b) => b.from - a.from || Number(inserts(a)) - Number(inserts(b)));
    for (const op of ops) {
      if ("as" in op) tr.setNodeMarkup(op.from, null, op.as.attrs, op.as.marks);
      else tr.step(new ReplaceStep(op.from, op.to, new Slice(op.put, 0, 0)));
    }
    const now = shownBlocks(codec, tr.doc);
    const same = now.length === theirs.length && now.every((node, i) => node.eq(theirs[i]!) || sameContent([node], [theirs[i]!]) || sameContent([said(node)], [theirs[i]!]));
    return same ? tr : null;
  } catch {
    // A change that the page's rules do not allow on its own, such as the parts of a table one by one.
    return null;
  }
}
