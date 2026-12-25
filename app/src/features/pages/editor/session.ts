// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import { Selection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { Arrivals } from "../markdown/arrivals";
import { loadMarkdown, rebaseSnapshot, saveMarkdown, type Loaded } from "../markdown/lossless";
import { loadedBlocks, type LoadedBlock } from "../markdown/marked-blocks";
import { loadFolds } from "./blocks/folds";
import { milkdownCodec, topLevel } from "./milkdown-codec";
import { LOAD_META, TAKE_META } from "./sections/key";
import { shownBlocks, takeIn } from "./take-in";

export interface OpenNote {
  /** The body as it should be written to disk now. */
  save(): string;
  /** The top-level blocks as loaded: the lines of the body each spans, and
   * the editor's nodes for it. Agent marks come by line. */
  readonly blocks: readonly LoadedBlock<Node>[];
  /** Shows `body`, which the file says now, by changing what differs: the caret and the page's undo stay. It is the page as
   * loaded from then on. */
  show(body: string): void;
}

/** The note open in each editor, for a large paste to tell what it brings. */
const arrivals = new WeakMap<EditorView, Arrivals<Node>>();
export const arrivalsIn = (view: EditorView): Arrivals<Node> | undefined => arrivals.get(view);

/** Replaces the editor's document with `body`. Loading is not undoable. */
export function openNote(crepe: Crepe, body: string): OpenNote {
  const ctx = crepe.editor.ctx;
  const codec = milkdownCodec(ctx);
  const view = ctx.get(editorViewCtx);
  let pasted: Arrivals<Node>;
  let blocks: readonly LoadedBlock<Node>[];
  /** The page is as `loaded` says: its blocks are written back as they stand there. */
  const from = (loaded: Loaded<Node>, shown: readonly Node[]) => {
    const snapshot = rebaseSnapshot(codec, loaded.snapshot, shown);
    pasted = new Arrivals(codec, snapshot);
    arrivals.set(view, pasted);
    blocks = loadedBlocks(snapshot);
  };
  const load = (loaded: Loaded<Node>) => {
    const { state } = view;
    const tr = state.tr.replaceWith(0, state.doc.content.size, Fragment.from(loaded.nodes));
    loadFolds(view);
    // Opening a page: the sections folded last time are folded again.
    view.dispatch(tr.setMeta("addToHistory", false).setMeta(LOAD_META, true));
    from(loaded, topLevel(view.state.doc));
  };
  load(loadMarkdown(codec, body));
  return {
    save: () => saveMarkdown(codec, pasted.snapshot, topLevel(ctx.get(editorViewCtx).state.doc)),
    get blocks() {
      return blocks;
    },
    show(now) {
      const loaded = loadMarkdown(codec, now);
      const tr = takeIn(view.state, codec, loaded.nodes, view.hasFocus() ? view.state.selection.head : null);
      if (!tr) {
        const { head } = view.state.selection;
        load(loaded);
        const { doc, tr: back } = view.state;
        view.dispatch(back.setSelection(Selection.near(doc.resolve(Math.min(head, doc.content.size)))).setMeta("addToHistory", false));
        return;
      }
      view.dispatch(tr.setMeta("addToHistory", false).setMeta(TAKE_META, true));
      from(loaded, shownBlocks(codec, view.state.doc));
    },
  };
}
