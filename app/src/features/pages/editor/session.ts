// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { Arrivals } from "../markdown/arrivals";
import { blocksOf } from "../../changes/blocks";
import { loadMarkdown, rebaseSnapshot, saveMarkdown, type Snapshot } from "../markdown/lossless";
import { loadedBlocks, type LoadedBlock } from "../markdown/marked-blocks";
import { loadFolds } from "./blocks/folds";
import { isBlankNode, milkdownCodec, topLevel } from "./milkdown-codec";
import { patchDoc } from "./patch-doc";
import { finishBigPaste } from "./paste-big";
import { LOAD_META } from "./sections/key";

export interface OpenNote {
  /** The body as it should be written to disk now. */
  save(): string;
  /** The top-level blocks as loaded: the lines of the body each spans, and
   * the editor's nodes for it. Agent marks come by line. */
  readonly blocks: readonly LoadedBlock<Node>[];
  /** Goes on with `body`, another version of the page, touching only the blocks that differ; undo does not take it back. `sent`
   * gives the change to the editor. False when it could not: then the page has to be opened again. */
  takeIn(body: string, sent: (tr: Transaction) => void): boolean;
  /** The block the caret is in, as a stretch of the body as it would be written now; null in an empty line. */
  caretBlock(): { from: number; to: number } | null;
  /** The elements that show the blocks at these places of the body as it would be written now, each once. */
  blocksAt(offsets: readonly number[]): HTMLElement[];
}

/** The note open in each editor, for a large paste to tell what it brings. */
const arrivals = new WeakMap<EditorView, Arrivals<Node>>();
export const arrivalsIn = (view: EditorView): Arrivals<Node> | undefined => arrivals.get(view);

/** Replaces the editor's document with `body`. Loading is not undoable. */
export function openNote(crepe: Crepe, body: string): OpenNote {
  const ctx = crepe.editor.ctx;
  const codec = milkdownCodec(ctx);
  const view = ctx.get(editorViewCtx);
  const loaded = loadMarkdown(codec, body);
  const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, Fragment.from(loaded.nodes));
  loadFolds(view);
  // Opening a page: the sections folded last time are folded again.
  view.dispatch(tr.setMeta("addToHistory", false).setMeta(LOAD_META, true));
  let snapshot = rebaseSnapshot(codec, loaded.snapshot, topLevel(view.state.doc));
  let pasted = new Arrivals(codec, snapshot);
  arrivals.set(view, pasted);
  const doc = () => ctx.get(editorViewCtx).state.doc;
  const save = () => saveMarkdown(codec, pasted.snapshot, topLevel(doc()));
  /** The editor's blocks, each with its stretch of `body`, the page as it would be written now. */
  const stretches = (body: string) => {
    let at = 0;
    return holding(loadMarkdown(codec, body).snapshot, topLevel(doc()))?.units.map(({ gap, src, nodes }) => ({ from: at + gap.length, to: (at += gap.length + src.length), nodes }));
  };
  return {
    save,
    get blocks() {
      return loadedBlocks(snapshot);
    },
    takeIn(next, sent) {
      // What is still coming in from a large paste is the person's: it has to be in before anything is compared.
      finishBigPaste(view);
      const { nodes, snapshot: read } = loadMarkdown(codec, next);
      const tr = view.state.tr;
      if (!patchDoc(tr, nodes)) return false;
      sent(tr.setMeta("addToHistory", false));
      const held = holding(read, topLevel(doc()));
      if (!held) return false;
      snapshot = held;
      pasted = new Arrivals(codec, snapshot);
      arrivals.set(view, pasted);
      return save() === next;
    },
    caretBlock() {
      const body = save();
      const { $head } = view.state.selection;
      const block = doc().maybeChild($head.index(0));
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
      doc().forEach((node, pos) => {
        const element = wanted.has(node) ? view.nodeDOM(pos) : null;
        if (element instanceof HTMLElement) found.push(element);
      });
      return found;
    },
  };
}

/** `snapshot` with the nodes the editor holds for each of its blocks, empty lines between them left out; null when they are not the
 * same blocks. */
function holding(snapshot: Snapshot<Node>, nodes: readonly Node[]): Snapshot<Node> | null {
  const shown = nodes.filter((node) => !isBlankNode(node));
  const read = snapshot.units.flatMap((unit) => unit.nodes);
  if (read.length !== shown.length || read.some((node, i) => node.type !== shown[i]!.type)) return null;
  let at = 0;
  return { ...snapshot, units: snapshot.units.map((unit) => ({ ...unit, nodes: shown.slice(at, (at += unit.nodes.length)) })) };
}
