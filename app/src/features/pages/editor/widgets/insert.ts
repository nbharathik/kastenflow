// Putting a widget in the page: in place of the empty line the caret is in, or
// after the block it is in, with a line under it to go on writing.

import { NodeSelection, type Command } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { WidgetOpen } from "../links";

/** The widget each editor is about to draw for the first time, and what opens with it. */
const opening = new WeakMap<EditorView, { source: string; what: WidgetOpen }>();

/** What the widget holding `source` opens with, asked once by its view. */
export function takeOpen(view: EditorView, source: string): WidgetOpen | undefined {
  const next = opening.get(view);
  if (next?.source !== source) return undefined;
  opening.delete(view);
  return next.what;
}

/** Inserts the widget `source`; `open` opens its settings (or the box to ask in) at once. */
export function insertWidget(source: string, open?: WidgetOpen): Command {
  return (state, dispatch, view) => {
    const { widget, paragraph } = state.schema.nodes;
    if (!widget || !paragraph) return false;
    if (!dispatch) return true;
    const { $from } = state.selection;
    const tr = state.tr;
    const line = $from.parent;
    const node = widget.create({ value: source });
    let at: number;
    if (line.type === paragraph && line.content.size === 0 && $from.depth > 0 && $from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), widget)) {
      at = $from.before();
      tr.replaceWith(at, $from.after(), node);
    } else {
      // The nearest place below that holds blocks: a title or a table cell does not.
      let depth = $from.depth;
      while (depth > 0 && !$from.node(depth - 1).canReplaceWith($from.indexAfter(depth - 1), $from.indexAfter(depth - 1), widget)) depth--;
      at = depth > 0 ? $from.after(depth) : state.doc.content.size;
      tr.insert(at, node);
    }
    const end = at + node.nodeSize;
    const $end = tr.doc.resolve(end);
    if (!$end.nodeAfter && $end.parent.canReplaceWith($end.index(), $end.index(), paragraph)) tr.insert(end, paragraph.create());
    tr.setSelection(NodeSelection.create(tr.doc, at));
    if (open && view) opening.set(view, { source, what: open });
    dispatch(tr.scrollIntoView());
    return true;
  };
}
