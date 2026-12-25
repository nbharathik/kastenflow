// One note open in the editor: load its body through the lossless layer, and
// write it back so that unchanged blocks keep their exact bytes.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { Fragment, type Node } from "@milkdown/kit/prose/model";
import { Selection } from "@milkdown/kit/prose/state";

import { Arrivals } from "../markdown/arrivals";
import { rebaseSnapshot, saveMarkdown, type Loaded } from "../markdown/lossless";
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
   * loaded from then on. */
  show(body: string): void;
  /** Remembers what can be undone, for when the page `key` comes back; `body` is what was last saved of it. */
  leave(key: string | undefined, body: string): void;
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
    const tr = state.tr.replaceWith(0, state.doc.content.size, content);
    loadFolds(view);
    // Opening a page: the sections folded last time are folded again.
    view.dispatch(tr.setMeta("addToHistory", false).setMeta(LOAD_META, true));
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
  return {
    save: () => saveMarkdown(codec, pasted.snapshot, topLevel(wholePage(view)), memory),
    words: () => quick(pasted.snapshot, topLevel(view.state.doc)),
    get blocks() {
      return (blocks ??= loadedBlocks(rebaseSnapshot(codec, read(base.text).snapshot, base.shown)));
    },
    show(now) {
      const loaded = read(now);
      const tr = takeIn(view.state, codec, loaded.nodes, view.hasFocus() ? view.state.selection.head : null);
      if (!tr) {
        const { head } = view.state.selection;
        load(now, loaded);
        const { doc, tr: back } = view.state;
        view.dispatch(back.setSelection(Selection.near(doc.resolve(Math.min(head, doc.content.size)))).setMeta("addToHistory", false));
        return;
      }
      view.dispatch(tr.setMeta("addToHistory", false).setMeta(TAKE_META, true));
      const shown = shownBlocks(codec, view.state.doc);
      from(now, shown, new Arrivals(codec, rebaseSnapshot(codec, loaded.snapshot, shown)));
    },
    leave: (key, last) => {
      keepFolds(view, key);
      keepUndo(key, view.state, last, pasted);
    },
  };
}
