// What Enter and Tab do to blocks where ProseMirror's own meaning is not what
// people expect: a new line after a ticked to-do is an open one, Tab never types
// spaces into a sentence, and Backspace at the start of a line first takes off
// what the line is, one thing at a time, before it joins the line above.

import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import { lift, splitBlock } from "@milkdown/kit/prose/commands";
import { liftListItem, splitListItem } from "@milkdown/kit/prose/schema-list";
import { NodeSelection, TextSelection, type Command, type EditorState } from "@milkdown/kit/prose/state";
import { $shortcut } from "@milkdown/kit/utils";

import { isBesideEmbed } from "./beside-embed";
import { tableDepth } from "./places";

const HOLDERS = new Set(["blockquote", "callout"]);

/** The list item whose own line the caret is in: its first paragraph, not a block further down in it. */
export function itemLine(state: EditorState): { $from: ResolvedPos; item: Node } | null {
  const { $from, empty } = state.selection;
  if (!empty || !(state.selection instanceof TextSelection) || $from.depth < 3) return null;
  const item = $from.node(-1);
  return item.type.name === "list_item" && $from.index(-1) === 0 ? { $from, item } : null;
}

/** Enter in a to-do: the next one is open, whatever this one is. At the very start
 * the new line comes above, and the words keep their tick. */
export const enterInTodo: Command = (state, dispatch) => {
  const at = itemLine(state);
  if (!at || at.item.attrs.checked !== true || at.$from.parent.content.size === 0) return false;
  const { $from, item } = at;
  const attrs = { ...item.attrs, checked: false };
  if ($from.parentOffset > 0) return splitListItem(item.type, attrs)(state, dispatch);
  const above = item.type.create(attrs, state.schema.nodes.paragraph!.create());
  dispatch?.(state.tr.insert($from.before(-1), above).scrollIntoView());
  return true;
};

/** Backspace at the start of a heading makes it text; at the start of an item it takes the item out one level,
 * and out of the list at the last one. */
export const backspaceAtStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0) return false;
  if ($from.parent.type.name === "heading") {
    dispatch?.(state.tr.setNodeMarkup($from.before(), state.schema.nodes.paragraph).scrollIntoView());
    return true;
  }
  const at = itemLine(state);
  if (at) return liftListItem(at.item.type)(state, dispatch);
  // The first line of a quote, or of a callout without a title, comes out of it.
  return HOLDERS.has($from.node(-1)?.type.name) && $from.index(-1) === 0 && lift(state, dispatch);
};

/** Delete at the end of an item brings the words of the next one, or of the first one in it, up to the caret. */
export const deleteAtItemEnd: Command = (state, dispatch) => {
  const at = itemLine(state);
  if (!at || at.$from.parentOffset < at.$from.parent.content.size) return false;
  const { $from, item } = at;
  const inside = item.childCount > 1 ? item.child(1) : null;
  // Where the next item starts: in the list right under this line, or beside this item.
  const start = inside ? (inside.firstChild?.type.name === "list_item" ? $from.after() + 1 : -1) : $from.index(-2) < $from.node(-2).childCount - 1 ? $from.after(-1) : -1;
  const next = start < 0 ? null : state.doc.nodeAt(start);
  if (!next) return false;
  const tr = state.tr;
  const kept: Node[] = [];
  next.forEach((child, _offset, index) => void (index > 0 && kept.push(child)));
  if (inside && kept.length > 0) {
    // What was in the joined item moves up in its place.
    const only = kept.length === 1 && kept[0]!.type === inside.type ? kept[0]! : null;
    if (!only) return false;
    tr.replaceWith(start, start + next.nodeSize, only.content);
  } else if (inside && inside.childCount === 1) tr.delete(start - 1, start - 1 + inside.nodeSize);
  else tr.replaceWith(start, start + next.nodeSize, []);
  // Beside: the next item's own blocks become this one's.
  if (!inside && kept.length > 0) tr.insert($from.after(), kept);
  tr.insert($from.pos, next.firstChild!.content);
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.pos)).scrollIntoView());
  return true;
};

/** Shift+Enter: a new line in the same block. A heading is one line in the file, so there it is a new block. */
export const newLine: Command = (state, dispatch) => {
  const { $from } = state.selection;
  const { hardbreak } = state.schema.nodes;
  if (!hardbreak || !(state.selection instanceof TextSelection) || $from.parent.type.spec.code) return false;
  if ($from.parent.type.name === "heading") return splitBlock(state, dispatch);
  dispatch?.(state.tr.replaceSelectionWith(hardbreak.create()).scrollIntoView());
  return true;
};

/** Tab in a sentence, and in a list where nothing can move, does nothing: it neither types
 * spaces nor jumps out of the page. With a block selected (Esc), or beside an embed, it goes on to the next control. */
const tabInText: Command = (state) => !(state.selection instanceof NodeSelection) && state.selection.$from.parent.isTextblock && tableDepth(state.selection.$from) === 0 && !isBesideEmbed(state);

/** Asked last, once lists and tables have had their say. */
export const tabKeys = $shortcut(() => ({
  Tab: { key: "Tab", onRun: () => tabInText, priority: 1 },
  "Shift-Tab": { key: "Shift-Tab", onRun: () => tabInText, priority: 1 },
}));

/** At the first (or last) place of a column there is nothing to join: the key stops there, and is not left to the
 * browser, which would pull the columns into each other. */
export const stopAtColumnEdge =
  (side: "start" | "end"): Command =>
  (state) => {
    const { $from, empty } = state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parentOffset !== (side === "start" ? 0 : $from.parent.content.size)) return false;
    for (let depth = $from.depth - 1; depth > 0; depth--) {
      if ($from.index(depth) !== (side === "start" ? 0 : $from.node(depth).childCount - 1)) return false;
      if ($from.node(depth).type.name === "column") return true;
    }
    return false;
  };
