// The page's own undo, as the window's undo sees it: whether something was
// written since a moment, and taking that back while the text does not have
// the focus. A moment is how far the history went then; it falls with the
// history, so that what is written after an undo counts as newer again.

import type { Ctx } from "@milkdown/kit/ctx";
import { editorStateOptionsCtx } from "@milkdown/kit/core";
import { closeHistory, redo, redoDepth, undo, undoDepth } from "@milkdown/kit/prose/history";
import { Plugin, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { carryOf, takeCarried, type CarriedUndo } from "./carry-undo";

type Way = "undo" | "redo";
/** How many steps the history held each way. */
export type PageMark = Record<Way, number>;

export interface PageHistory {
  mark(): PageMark;
  /** Whether there is something to take back (or to do again) that came after `mark`; with no mark, anything at all. */
  newer(way: Way, mark: PageMark | undefined): boolean;
  /** Takes the last change back, or does it again, and shows where. False when there is none. */
  go(way: Way): boolean;
  /** All that can be taken back, for another editor of the same page; null when there is nothing. */
  carry(): CarriedUndo | null;
  /** Goes on with what another editor of this page carried. */
  take(carried: CarriedUndo): void;
}

const depths = (state: EditorState): PageMark => ({ undo: Number(undoDepth(state)), redo: Number(redoDepth(state)) });

/** The moments asked for in each editor. */
const marks = new WeakMap<EditorView, PageMark[]>();

const followMarks = () =>
  new Plugin({
    view: () => ({
      update(view, before) {
        if (view.state.doc === before.doc) return;
        const now = depths(view.state);
        for (const mark of marks.get(view) ?? []) {
          mark.undo = Math.min(mark.undo, now.undo);
          mark.redo = Math.min(mark.redo, now.redo);
        }
      },
    }),
  });

/** Call from `editor.config`. */
export function configurePageHistory(ctx: Ctx): void {
  ctx.update(editorStateOptionsCtx, (prev) => (options) => {
    const next = prev(options);
    return { ...next, plugins: [...(next.plugins ?? []), followMarks()] };
  });
}

/** Moments kept for one editor: more than the window's undo has steps, both ways. */
const KEPT = 60;

export function historyOf(view: EditorView): PageHistory {
  return {
    mark() {
      // Typing goes on in the same step of the history for a moment; what comes after this is a step of its own.
      if (!view.composing) view.dispatch(closeHistory(view.state.tr));
      const mark = depths(view.state);
      marks.set(view, [...(marks.get(view) ?? []), mark].slice(-KEPT));
      return mark;
    },
    newer: (way, mark) => view.editable && depths(view.state)[way] > (mark?.[way] ?? 0),
    go: (way) => (way === "undo" ? undo : redo)(view.state, view.dispatch),
    carry: () => carryOf(view.state),
    take: (carried) => void takeCarried(view, carried),
  };
}
