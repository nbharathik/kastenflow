// An outline with headings, pasted, is a talk: a slide for each heading with what stands under it, after the slide shown. One undo takes
// all of them back, and Paste in place keeps the words as words.

import { isEmptyPlaceholder } from "../canvas/empty.ts";
import type { EditorSession } from "../session/session.ts";

const HEADING = /^#{1,3}\s+\S/;

/** Whether the words are an outline of several slides: two headings or more, and one of them at the start. */
export function hasHeadings(words: string): boolean {
  const lines = words.split(/\r\n?|\n/).filter((line) => line.trim() !== "");
  return HEADING.test(lines[0] ?? "") && lines.filter((line) => HEADING.test(line)).length > 1;
}

/** Makes the slides and goes to the first. A slide with nothing on it was where they were pasted, so they take its place. */
export function slidesOf(session: EditorSession, words: string): void {
  const { id, elements, notes } = session.slide;
  const empty = elements.every(isEmptyPlaceholder) && !notes;
  const markdown = words.replace(/\r\n?/g, "\n");
  const done = session.run(() =>
    session.core.applyBatch([["add_page_slides", { markdown, title: "", split: 0, sizes: {}, after: id }], ...(empty ? [["delete_slides", { ids: [id] }] as ["delete_slides", { ids: string[] }]] : [])]),
  );
  const made = (done?.[0]?.output as { slides?: string[] } | undefined)?.slides ?? [];
  if (!made[0]) return;
  session.goTo(made[0]);
  session.host.notify?.(`Made ${made.length} slides from the outline. Undo takes them back; Paste in place keeps the words in one box.`);
}
