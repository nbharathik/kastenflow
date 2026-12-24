// What Enter and Tab do to blocks where ProseMirror's own meaning is not what
// people expect: a new line after a ticked to-do is an open one, and Tab never
// types spaces into a sentence.

import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import { splitListItem } from "@milkdown/kit/prose/schema-list";
import { NodeSelection, TextSelection, type Command, type EditorState } from "@milkdown/kit/prose/state";
import { $shortcut } from "@milkdown/kit/utils";

import { tableDepth } from "./places";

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

/** Tab in a sentence, and in a list where nothing can move, does nothing: it neither types
 * spaces nor jumps out of the page. With a block selected (Esc) it goes on to the next control. */
const tabInText: Command = (state) => !(state.selection instanceof NodeSelection) && state.selection.$from.parent.isTextblock && tableDepth(state.selection.$from) === 0;

/** Asked last, once lists and tables have had their say. */
export const tabKeys = $shortcut(() => ({
  Tab: { key: "Tab", onRun: () => tabInText, priority: 1 },
  "Shift-Tab": { key: "Shift-Tab", onRun: () => tabInText, priority: 1 },
}));
