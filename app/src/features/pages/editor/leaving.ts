// An editor that goes away takes its parts apart one by one before its view
// is gone: what still draws in it then would call on parts that are not
// there any more.

import type { EditorView } from "@milkdown/kit/prose/view";

const left = new WeakSet<EditorView>();

/** The editor is about to be taken apart. */
export const leaveView = (view: EditorView): void => void left.add(view);

/** Whether the editor is gone, or going: nothing is to be drawn in it any more. */
export const isLeft = (view: EditorView): boolean => view.isDestroyed || left.has(view);
