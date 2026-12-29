// The arrows, on their way through the page's text. A picture, a line, an
// embed or a formula has no text to stand in, so the arrows pick it, and the
// next press goes on into the text after it; with a block picked by Esc they go
// from block to block instead (block-nav.ts). The caret never rests in a body
// that is folded away.

import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { foldAt } from "../blocks/folds";
import { isTitle } from "../blocks/titles";
import { pickedBlocks } from "./block-range";
import { blockBeside, blockFrom, isLoneLink, isSolid } from "./block-walk";
import { focusEnd } from "./focus";
import { goToTitle } from "./leave-top";
import { tableDepth } from "./places";

interface Passage {
  /** A block without text is picked on the way through the text, not to work with blocks. */
  passing: boolean;
  /** Where the caret was before Ctrl+A picked blocks, for Esc to go back to. */
  back: number | null;
}

const key = new PluginKey<Passage>("KASTEN_PASS_BLOCKS");
const NONE: Passage = { passing: false, back: null };

export const isPassing = (state: EditorState): boolean => key.getState(state)?.passing ?? false;

/** Marks `tr`, which picks blocks with Ctrl+A, with the caret of before. */
export const keepCaret = (tr: Transaction, state: EditorState): Transaction =>
  tr.setMeta(key, key.getState(state)?.back ?? (state.selection instanceof TextSelection ? state.selection.head : null));

/** Esc after Ctrl+A: the caret goes back to where it was, not to the end of the page. */
export const backToCaret: Command = (state, dispatch) => {
  const back = key.getState(state)?.back ?? null;
  if (back === null || !pickedBlocks(state.selection)) return false;
  dispatch?.(state.tr.setSelection(Selection.near(state.doc.resolve(back))));
  return true;
};

const pick = (state: EditorState, pos: number) => state.tr.setSelection(NodeSelection.create(state.doc, pos)).scrollIntoView();

/** From a picked block without text to what comes after it, or before it. */
function goOn(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, view: EditorView, dir: -1 | 1): boolean {
  const picked = pickedBlocks(state.selection)!;
  const next = blockBeside(state, view, picked, dir);
  if (!dispatch) return true;
  if (next && isSolid(next.node)) dispatch(pick(state, next.pos));
  else if (next) {
    const text = Selection.findFrom(state.doc.resolve(dir > 0 ? picked.to : picked.from), dir, true);
    if (text) dispatch(state.tr.setSelection(text).scrollIntoView());
  } else if (dir > 0) focusEnd(view);
  else goToTitle(view);
  return true;
}

/** Where a search for the next block starts from: past what is folded under a title, and past the table from its outer rows. */
function edgeOf(state: EditorState, view: EditorView, dir: -1 | 1, across: boolean): number {
  const { $from } = state.selection;
  const table = tableDepth($from);
  if (table && !across && $from.index(table) === (dir > 0 ? $from.node(table).childCount - 1 : 0)) return dir > 0 ? $from.after(table) : $from.before(table);
  if (dir > 0 && isTitle($from.parent) && foldAt($from.before(-1), view)?.isOpen === false) return $from.after(-1);
  return dir > 0 ? $from.after() : $from.before();
}

/** An arrow at the edge of a text picks the block beside it when that has no text; `across` for Left and Right. */
export function passBlock(dir: -1 | 1, across = false): Command {
  return (state, dispatch, view) => {
    const { selection, doc } = state;
    if (!view) return false;
    if (selection instanceof NodeSelection) return !selection.node.isInline && isSolid(selection.node) && (across || isPassing(state)) && goOn(state, dispatch, view, dir);
    if (!(selection instanceof TextSelection) || !selection.empty || selection.$from.depth === 0) return false;
    const { $from } = selection;
    if (across && $from.parentOffset !== (dir > 0 ? $from.parent.content.size : 0)) return false;
    const edge = edgeOf(state, view, dir, across);
    const next = blockFrom(state, view, edge, dir);
    if (!next || !isSolid(next.node)) return false;
    // Other text in between comes first.
    const text = Selection.findFrom(doc.resolve(edge), dir, true);
    if (text && (dir > 0 ? text.from < next.pos : text.from > next.pos + next.node.nodeSize)) return false;
    // Asked last: it measures the line.
    if (!across && !view.endOfTextblock(dir > 0 ? "down" : "up")) return false;
    dispatch?.(pick(state, next.pos));
    return true;
  };
}

/** Enter with a line, a picture or an embed picked: a new line below it. */
export const lineBelow: Command = (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection)) return false;
  const { node, $to } = selection;
  const embed = isLoneLink(node) && node.firstChild!.attrs.embed === true;
  const paragraph = state.schema.nodes.paragraph!;
  if (!(embed || node.type.name === "hr" || node.type.name === "image-block") || !$to.parent.canReplaceWith($to.index(), $to.index(), paragraph)) return false;
  const tr = state.tr.insert(selection.to, paragraph.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, selection.to + 1)).scrollIntoView());
  return true;
};

/** The end of the title of the outermost folded block whose body `selection` is in, or null. */
function outOfFold({ $from }: Selection, view: EditorView): number | null {
  for (let depth = 1; depth < $from.depth; depth++) {
    const node = $from.node(depth);
    if (!node.firstChild || !isTitle(node.firstChild) || $from.index(depth) === 0) continue;
    if (foldAt($from.before(depth), view)?.isOpen === false) return $from.start(depth) + node.firstChild.nodeSize - 1;
  }
  return null;
}

export const passBlocks = $prose(
  () =>
    new Plugin<Passage>({
      key,
      state: {
        init: () => NONE,
        apply(tr, prev, old, state) {
          const back = tr.getMeta(key) as number | null | undefined;
          if (back !== undefined) return { passing: false, back };
          if (tr.docChanged) return NONE;
          if (!tr.selectionSet) return prev;
          const { selection } = state;
          const passing = selection instanceof NodeSelection && isSolid(selection.node) && (prev.passing || !pickedBlocks(old.selection));
          return passing ? { passing, back: null } : NONE;
        },
      },
      view: () => ({
        update(view, before) {
          const { selection } = view.state;
          // The browser's own arrows pass a folded body by; the way out of code or from a picked block is worked out from the document.
          if (!(before.selection instanceof NodeSelection) && !before.selection.$from.parent.type.spec.code) return;
          if (!(selection instanceof TextSelection) || !selection.empty || selection.eq(before.selection)) return;
          const title = outOfFold(selection, view);
          if (title !== null) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, title)));
        },
      }),
    }),
);
