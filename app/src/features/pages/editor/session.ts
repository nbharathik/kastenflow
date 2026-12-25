// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { Arrivals } from "../markdown/arrivals";
import { rebaseSnapshot, saveMarkdown } from "../markdown/lossless";
import { loadedBlocks, type LoadedBlock } from "../markdown/marked-blocks";
import { loadFolds } from "./blocks/folds";
import { giveUndo, keepUndo, takeUndo } from "./kept-undo";
import { milkdownCodec, topLevel } from "./milkdown-codec";
import { parsed } from "./parsed";
import { LOAD_META } from "./sections/key";

export interface OpenNote {
  /** The body as it should be written to disk now. */
  save(): string;
  /** The top-level blocks as loaded: the lines of the body each spans, and
   * the editor's nodes for it. Agent marks come by line. Worked out when asked for. */
  readonly blocks: readonly LoadedBlock<Node>[];
  /** Remembers what can be undone, for when the page `key` comes back; `body` is what was last saved of it. */
  leave(key: string | undefined, body: string): void;
}

/** The note open in each editor, for a large paste to tell what it brings. */
const arrivals = new WeakMap<EditorView, Arrivals<Node>>();
export const arrivalsIn = (view: EditorView): Arrivals<Node> | undefined => arrivals.get(view);

/** Replaces the editor's document with `body`. Loading is not undoable. An editor of the window's pool (`pooled`) keeps what it read for the
 * next time, and gives a page left with this very text (`key`) its undo back. */
export function openNote(crepe: Crepe, body: string, pooled?: { key: string | undefined }): OpenNote {
  const ctx = crepe.editor.ctx;
  const codec = milkdownCodec(ctx);
  // The note is of this view alone: the editor may hold another page by the time something late asks.
  const view = ctx.get(editorViewCtx);
  const left = pooled ? takeUndo(pooled.key, body) : null;
  const loaded = left ? null : parsed(codec, body, pooled !== undefined);
  const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, left ? left.doc.content : Fragment.from(loaded!.nodes));
  loadFolds(view);
  // Opening a page: the sections folded last time are folded again.
  view.dispatch(tr.setMeta("addToHistory", false).setMeta(LOAD_META, true));
  if (left && !giveUndo(view, left)) return openNote(crepe, body, pooled);
  const pasted = left?.arrivals ?? new Arrivals(codec, rebaseSnapshot(codec, loaded!.snapshot, topLevel(view.state.doc)));
  arrivals.set(view, pasted);
  const opened = topLevel(view.state.doc);
  let blocks: readonly LoadedBlock<Node>[] | null = null;
  return {
    save: () => saveMarkdown(codec, pasted.snapshot, topLevel(view.state.doc)),
    get blocks() {
      return (blocks ??= loadedBlocks(rebaseSnapshot(codec, (loaded ?? parsed(codec, body, true)).snapshot, opened)));
    },
    leave: (key, last) => keepUndo(key, view.state, last, pasted),
  };
}
