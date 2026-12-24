// A text that is too long for a slide is not taken: it could never be shown, and every change of the slide would draw all of it again.

import type { EditorSession } from "../session/session.ts";

/** The longest text a slide takes, in characters: a slide shows a few thousand. */
export const MOST_TEXT = 50_000;

/** Whether `words` are too many for a slide; it is said then, with where they can go. */
export function tooLong(session: EditorSession, words: string): boolean {
  if (words.length <= MOST_TEXT) return false;
  session.host.notify?.(`This text is too long for a slide, which takes up to ${MOST_TEXT.toLocaleString("en-US")} characters. Paste it in a page, or in the speaker notes.`);
  return true;
}
