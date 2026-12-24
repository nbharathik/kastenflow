// A slide that was added just now is there to be written on: its first empty text slot is selected, so the first letters land in the title,
// and a blank slide, which has no slot, is remembered here so that the first letters begin a title (see `type-in.ts`). A click on the
// slide, Escape, another slide or anything put on it ends that, and letters are the slide's one-key tools again.

import type { EditorSession } from "../session/session.ts";
import { isEmptyPlaceholder } from "./empty.ts";

/** The blank slide each editor is waiting for the first letter on. */
const waiting = new WeakMap<EditorSession, string>();

/** Whether the next letter begins the title of the blank slide shown. */
export function isReady(session: EditorSession): boolean {
  const { slideId, tool } = session.state;
  return waiting.get(session) === slideId && tool === "select" && session.slide.elements.length === 0;
}

/** Letters are tools again. Answers whether they were not. */
export function spendReady(session: EditorSession): boolean {
  return waiting.delete(session);
}

/** Makes the slide shown ready to type on, as it is after it was added: its first empty text slot selected, or waiting for a title when it is blank. */
export function readyToWrite(session: EditorSession): void {
  const slot = session.slide.elements.find((element) => element.type === "text" && !element.locked && isEmptyPlaceholder(element));
  if (slot) return session.select([slot.id]);
  const slide = session.state.slideId;
  if (session.slide.elements.length > 0) return;
  waiting.set(session, slide);
  const stop = session.subscribe(() => {
    if (waiting.get(session) === slide && isReady(session)) return;
    if (waiting.get(session) === slide) waiting.delete(session);
    stop();
  });
}

/** A deck with nothing written in it yet is opened ready to type its first title. */
export function readyWhenNew(session: EditorSession): void {
  const { slides } = session.deck;
  if (slides.length === 1 && session.state.selection.length === 0 && slides[0]?.elements.every(isEmptyPlaceholder)) readyToWrite(session);
}
