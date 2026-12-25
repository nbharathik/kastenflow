// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { Arrivals } from "../markdown/arrivals";
import { loadMarkdown, rebaseSnapshot, saveMarkdown } from "../markdown/lossless";
import { loadedBlocks, type LoadedBlock } from "../markdown/marked-blocks";
import { loadFolds } from "./blocks/folds";
import { rememberText } from "./columns/known-text";
import { rememberColumns } from "./columns/write";
import { milkdownCodec, topLevel } from "./milkdown-codec";
import { LOAD_META } from "./sections/key";

export interface OpenNote {
  /** The body as it should be written to disk now. */
  save(): string;
  /** The top-level blocks as loaded: the lines of the body each spans, and
   * the editor's nodes for it. Agent marks come by line. */
  readonly blocks: readonly LoadedBlock<Node>[];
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
  const snapshot = rebaseSnapshot(codec, loaded.snapshot, topLevel(view.state.doc));
  for (const { nodes, src } of snapshot.units) if (nodes.length === 1) (nodes[0]!.type.name === "columns" ? rememberColumns(ctx, nodes[0]!) : rememberText(nodes[0]!, src));
  const pasted = new Arrivals(codec, snapshot);
  arrivals.set(view, pasted);
  return {
    save: () => saveMarkdown(codec, pasted.snapshot, topLevel(ctx.get(editorViewCtx).state.doc)),
    blocks: loadedBlocks(snapshot),
  };
}
