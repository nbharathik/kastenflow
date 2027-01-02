// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { GapCursor } from "@milkdown/kit/prose/gapcursor";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Selection, type Transaction } from "@milkdown/kit/prose/state";

import { Arrivals } from "../markdown/arrivals";
import { blocksOf } from "../../changes/blocks";
import { rebaseSnapshot, saveMarkdown, type Loaded, type Snapshot } from "../markdown/lossless";
import { loadedBlocks, type LoadedBlock } from "../markdown/marked-blocks";
import { SaveMemory } from "../markdown/memory";
import { keepFolds, loadFolds, restoreFolds } from "./blocks/folds";
import { rememberText } from "./columns/known-text";
import { rememberColumns } from "./columns/write";
import { giveUndo, keepUndo, takeUndo } from "./kept-undo";
import { milkdownCodec, topLevel } from "./milkdown-codec";
import { parsed } from "./parsed";
import { wholePage } from "./paste-big";
import { hearsPastes } from "./paste-note";
import { quickWords } from "./quick-words";
import { foldKeyCtx, LOAD_META, TAKE_META } from "./sections/key";
import { shownBlocks, takeIn } from "./take-in";

export interface OpenNote {
  /** The body as it should be written to disk now. */
  save(): string;
  /** The body as it reads now, to draw something from while it is typed: quick, and never written anywhere. */
  words(): string;
  /** The top-level blocks as loaded: the lines of the body each spans, and
   * the editor's nodes for it. Agent marks come by line. Worked out when asked for. */
  readonly blocks: readonly LoadedBlock<Node>[];
  /** Shows `body`, which the file says now, by changing what differs: the caret and the page's undo stay. It is the page as
   * loaded from then on. `give` hands the change to the view, when it is not to be done just like that. */
  show(body: string, give?: (tr: Transaction) => void): void;
  /** The block the caret is in, as a stretch of the body as it would be written now; null in an empty line. */
  caretBlock(): { from: number; to: number } | null;
  /** The elements that show the blocks at these places of the body as it would be written now, each once. */
  blocksAt(offsets: readonly number[]): HTMLElement[];
  /** Remembers what can be undone, for when the page `key` comes back; `body` is what was last saved of it. */
  leave(key: string | undefined, body: string): void;
}

/** Does `put`, which shows another page, without holding a line of the page before in its place. Where the engine itself does not hold what
 * is seen (Safari's, on Macs and Linux), the editor's library does. The empty line of a new editor becomes the first paragraph of the page,
 * and where that stands further down, after a heading or a list, the page was scrolled down to it. The library asks for this style first. */
function unheld({ style }: HTMLElement, put: () => void): void {
  const own = style as { overflowAnchor?: string };
  if (own.overflowAnchor !== undefined) return put();
  own.overflowAnchor = "none";
  try {
    put();
  } finally {
    delete own.overflowAnchor;
  }
}

/** `tr` with no block picked by it: only a person picks one, and only then it shows that it is picked, and its tools. A page that ends with
 * a picture, a line or a view has its caret in the words before that, and one without any words under its last block. */
function picksNothing(tr: Transaction): Transaction {
  const { doc, selection } = tr;
  if (!(selection instanceof NodeSelection)) return tr;
  return tr.setSelection(Selection.findFrom(selection.$from, -1, true) ?? Selection.findFrom(selection.$to, 1, true) ?? new GapCursor(doc.resolve(doc.content.size)));
}

/** Replaces the editor's document with `body`. Loading is not undoable. An editor of the window's pool (`pooled`) keeps what it read for the
 * next time, and gives a page left with this very text (`key`) its undo back. */
export function openNote(crepe: Crepe, body: string, pooled?: { key: string | undefined }): OpenNote {
  const ctx = crepe.editor.ctx;
  const codec = milkdownCodec(ctx);
  // The note is of this view alone: the editor may hold another page by the time something late asks.
  const view = ctx.get(editorViewCtx);
  const read = (text: string) => parsed(codec, text, pooled !== undefined);
  let pasted: Arrivals<Node>;
  let memory: SaveMemory<Node>;
  /** The text the page is as it was loaded with, and the nodes that show it. */
  let base: { text: string; shown: readonly Node[] };
  let blocks: readonly LoadedBlock<Node>[] | null = null;
  const quick = quickWords(codec);
  /** The page is as `text` says: its blocks are written back as they stand there. */
  const from = (text: string, shown: readonly Node[], made: Arrivals<Node>) => {
    pasted = made;
    memory = new SaveMemory();
    // A large paste tells it what it brings.
    hearsPastes(view, made);
    base = { text, shown };
    blocks = null;
    // A block that goes into a column, or comes out of one, is written with the bytes it has now.
    for (const { nodes, src } of made.snapshot.units) {
      if (nodes.length !== 1) continue;
      if (nodes[0]!.type.name === "columns") rememberColumns(ctx, nodes[0]!);
      else rememberText(nodes[0]!, src);
    }
  };
  const fill = (content: Fragment) => {
    const { state } = view;
    const tr = picksNothing(state.tr.replaceWith(0, state.doc.content.size, content));
    loadFolds(view);
    // Opening a page: the sections folded last time are folded again.
    unheld(view.dom, () => view.dispatch(tr.setMeta("addToHistory", false).setMeta(LOAD_META, true)));
    restoreFolds(view, () => ctx.get(foldKeyCtx.key));
  };
  const load = (text: string, loaded: Loaded<Node>) => {
    fill(Fragment.from(loaded.nodes));
    const shown = topLevel(view.state.doc);
    from(text, shown, new Arrivals(codec, rebaseSnapshot(codec, loaded.snapshot, shown)));
  };
  const left = pooled ? takeUndo(pooled.key, body) : null;
  if (left) fill(left.doc.content);
  if (left && giveUndo(view, left)) from(body, topLevel(view.state.doc), left.arrivals);
  else load(body, read(body));
  const save = () => saveMarkdown(codec, pasted.snapshot, topLevel(wholePage(view)), memory);
  /** The editor's blocks, each with its stretch of `text`, the page as it would be written now. */
  const stretches = (text: string) => {
    let at = 0;
    return holding(read(text).snapshot, shownBlocks(codec, view.state.doc))?.units.map(({ gap, src, nodes }) => ({ from: at + gap.length, to: (at += gap.length + src.length), nodes }));
  };
  return {
    save,
    words: () => quick(pasted.snapshot, topLevel(view.state.doc)),
    get blocks() {
      return (blocks ??= loadedBlocks(rebaseSnapshot(codec, read(base.text).snapshot, base.shown)));
    },
    show(now, give = (tr) => view.dispatch(tr)) {
      const loaded = read(now);
      const { head } = view.state.selection;
      // What was picked stays picked.
      const as = view.state.selection instanceof NodeSelection ? (tr: Transaction) => tr : picksNothing;
      const tr = takeIn(view.state, codec, loaded.nodes, view.hasFocus() ? head : null);
      if (!tr) {
        load(now, loaded);
        const { doc, tr: back } = view.state;
        view.dispatch(as(back.setSelection(Selection.near(doc.resolve(Math.min(head, doc.content.size))))).setMeta("addToHistory", false));
        return;
      }
      give(as(tr).setMeta("addToHistory", false).setMeta(TAKE_META, true));
      const shown = shownBlocks(codec, view.state.doc);
      from(now, shown, new Arrivals(codec, rebaseSnapshot(codec, loaded.snapshot, shown)));
    },
    caretBlock() {
      const body = save();
      const { $head } = view.state.selection;
      const block = view.state.doc.maybeChild($head.index(0));
      const own = block && stretches(body)?.find(({ nodes }) => nodes.includes(block));
      if (!own) return null;
      // In a list only the item counts: the others are not being written in.
      const inside = blocksOf(body).filter((one) => one.start >= own.from && one.end <= own.to);
      const item = $head.depth > 1 && inside.length === block.childCount ? inside[$head.index(1)] : undefined;
      return item ? { from: item.start, to: item.end } : { from: own.from, to: own.to };
    },
    blocksAt(offsets) {
      const all = stretches(save()) ?? [];
      const wanted = new Set(offsets.flatMap((at) => all.find(({ to }) => at < to)?.nodes ?? []));
      const found: HTMLElement[] = [];
      view.state.doc.forEach((node, pos) => {
        const element = wanted.has(node) ? view.nodeDOM(pos) : null;
        if (element instanceof HTMLElement) found.push(element);
      });
      return found;
    },
    leave: (key, last) => {
      keepFolds(view, key);
      keepUndo(key, view.state, last, pasted);
    },
  };
}

/** `snapshot` with `shown`, the nodes the editor holds, for its blocks; null when they are not the
 * same blocks. */
function holding(snapshot: Snapshot<Node>, shown: readonly Node[]): Snapshot<Node> | null {
  const read = snapshot.units.flatMap((unit) => unit.nodes);
  if (read.length !== shown.length || read.some((node, i) => node.type !== shown[i]!.type)) return null;
  let at = 0;
  return { ...snapshot, units: snapshot.units.map((unit) => ({ ...unit, nodes: shown.slice(at, (at += unit.nodes.length)) })) };
}
