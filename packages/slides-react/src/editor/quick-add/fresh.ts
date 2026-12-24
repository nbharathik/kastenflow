// A text box made by the text tool, the T key, the Insert menu or the gallery starts empty and open for typing. It stays where it was put
// even if it is closed with nothing typed (it shows a prompt and a faint outline in the editor, and the check of the deck reports it
// while it is empty), as in Keynote. What is remembered here is only which box was made just now, so that the first words typed into it
// are one step of undo with the box: one Undo takes the box and its words back together. A box that a letter opened is remembered the same
// way, so that the letter is one step with the words typed after it.

import type { EditorSession } from "../session/session.ts";

/** The steps the words typed next can be part of: the box being made, and the letter that opened it. */
const OPENING: ReadonlySet<string | undefined> = new Set(["add_elements", "set_rich_text"]);

interface Mark {
  id: string;
  /** The slide it was made on: the words can only join the step from there. */
  slide: string;
  /** The count of changes to the deck just after it was made; the same count later means nothing has happened to the deck since. */
  revision: number;
}

const marks = new WeakMap<EditorSession, Mark>();

/** Notes that a text box has just been made and opened, or opened by a letter that is in it now. */
export function markFresh(session: EditorSession, id: string): void {
  marks.set(session, { id, slide: session.state.slideId, revision: session.state.revision });
}

/**
 * Whether the box was made (or opened by a letter) just now on that slide and nothing has been done to the deck since: the words typed
 * into it then join that step, so one undo takes the box, or the letter, and the words back together.
 */
export function isUntouched(session: EditorSession, id: string, slide: string): boolean {
  const mark = marks.get(session);
  return mark !== undefined && mark.id === id && mark.slide === slide && mark.revision === session.state.revision && OPENING.has(session.state.undoLabel);
}

/**
 * Called when the editing of a box has ended and what was typed is in the deck: the box is no longer the one made just now, so words
 * typed into it later are a step of their own. A box still open (the text layer being set up again, as a development build does on
 * purpose) keeps its mark. Nothing is ever removed here.
 */
export function spendFresh(session: EditorSession, id: string): void {
  const mark = marks.get(session);
  if (mark && mark.id === id && session.state.editing !== id) marks.delete(session);
}
