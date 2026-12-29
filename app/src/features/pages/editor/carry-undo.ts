// The undo of one editor given to another that shows the same page. An
// editor's history is made of steps of its own schema, so it goes as plain
// data: the page as it was before the first step, and the steps from there on,
// in the groups an undo takes back at once.

import { closeHistory, history, undo, undoDepth } from "@milkdown/kit/prose/history";
import { Node } from "@milkdown/kit/prose/model";
import { EditorState } from "@milkdown/kit/prose/state";
import { Step } from "@milkdown/kit/prose/transform";
import type { EditorView } from "@milkdown/kit/prose/view";

export interface CarriedUndo {
  from: unknown;
  /** The page as it is now: only an editor that shows just this takes the steps. */
  to: string;
  groups: unknown[][];
}

/** The most that goes along: a page is moved while a person waits. */
const MOST = 50;

/** The history of `state`, or null when there is nothing to take back. */
export function carryOf(state: EditorState): CarriedUndo | null {
  const depth = Math.min(MOST, Number(undoDepth(state)));
  if (depth === 0) return null;
  const groups: unknown[][] = [];
  // A state is only a value: taking its steps back here changes no page.
  let at = state;
  for (let i = 0; i < depth; i++) {
    const before = at;
    undo(before, (tr) => {
      // The steps that lead from the older page to the newer one, in their order.
      groups.unshift(tr.steps.map((step, n) => step.invert(tr.docs[n]!).toJSON()).reverse());
      at = before.apply(tr);
    });
    if (at === before) break;
  }
  return groups.length > 0 ? { from: at.doc.toJSON(), to: JSON.stringify(state.doc.toJSON()), groups } : null;
}

/** Gives `view` the history another editor had of the same page. False when the page is not the same, and it keeps its own. */
export function takeCarried(view: EditorView, carried: CarriedUndo): boolean {
  if (Number(undoDepth(view.state)) > 0 || JSON.stringify(view.state.doc.toJSON()) !== carried.to) return false;
  const { schema } = view.state;
  try {
    const plugin = history();
    let state = EditorState.create({ doc: Node.fromJSON(schema, carried.from), plugins: [plugin] });
    for (const group of carried.groups) {
      const tr = state.tr;
      for (const step of group) tr.step(Step.fromJSON(schema, step));
      state = state.apply(closeHistory(tr));
    }
    if (!state.doc.eq(view.state.doc)) return false;
    // As the history plugin hands itself a new state after an undo: the page itself is not touched.
    const key = (plugin as unknown as { key: string }).key;
    view.dispatch(view.state.tr.setMeta(key, { historyState: plugin.getState(state), redo: false }).setMeta("addToHistory", false));
    return true;
  } catch {
    // Steps this schema does not know: the page opens with an undo that starts here.
    return false;
  }
}
