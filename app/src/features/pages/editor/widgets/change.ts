// Writing a widget's new lines into the page. Quick changes of one widget (a
// counter clicked ten times, a slider drawn along) are one step for Undo: each
// joins the one before it while nothing else in the page changed in between.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { joinsLast } from "../undo-steps";

/** Changes further apart than this are two things a person did. */
export const GATHER_MS = 2000;

interface Last {
  pos: number;
  /** The page as that change left it. */
  doc: Node;
  at: number;
  /** The history's own time of the step. */
  time: number;
}

const last = new WeakMap<EditorView, Last>();

/** Puts `value` in the widget at `pos`; false when there is none now. */
export function writeWidget(view: EditorView, pos: number, value: string, gather = false, now = Date.now()): boolean {
  if (view.isDestroyed) return false;
  const { state } = view;
  const node = state.doc.nodeAt(pos);
  if (!node || node.type.name !== "widget") return false;
  if (node.attrs.value === value) return true;
  const tr = state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, value });
  // A widget that was picked stays picked.
  if (state.selection instanceof NodeSelection && state.selection.from === pos) tr.setSelection(NodeSelection.create(tr.doc, pos));
  const before = last.get(view);
  const joins = gather && before !== undefined && before.pos === pos && before.doc === state.doc && now - before.at < GATHER_MS;
  if (joins) joinsLast(tr.setTime(before.time));
  view.dispatch(tr);
  if (gather) last.set(view, { pos, doc: view.state.doc, at: now, time: tr.time });
  else last.delete(view);
  return true;
}
