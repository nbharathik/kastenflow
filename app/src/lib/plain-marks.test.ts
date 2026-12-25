import { expect, it } from "vitest";

import { plainMarks } from "./plain-marks";
import type { Span } from "./vault/search-types";

/** Lights `word` in `text`, then gives the text without signs, the lit part in angle brackets. */
function lit(text: string, word: string): string {
  const from = text.indexOf(word);
  const got = plainMarks(text, [[from, from + word.length] as Span]);
  const [a, b] = got.marks[0]!;
  return `${got.text.slice(0, a)}<${got.text.slice(a, b)}>${got.text.slice(b)}`;
}

it.each([
  ["- [ ] Press **Ctrl+N**, write a note", "note", "Press Ctrl+N, write a <note>"],
  ["[ ] Press `x` for a note, then **rest**", "note", "Press x for a <note>, then rest"],
  ["the work in [[library/a|Related notes]]", "note", "the work in Related <note>s"],
  ["Finish [[How people find notes]].", "note", "Finish How people find <note>s."],
  ["> [!tip] A note", "note", "A <note>"],
  ["2 * 3 and a_b stay in a note", "note", "2 * 3 and a_b stay in a <note>"],
])("%s", (text, word, shown) => {
  expect(lit(text, word)).toBe(shown);
});

it("keeps a sign that was looked for, and text without signs as it is", () => {
  expect(lit("[!note] Decided", "note")).toBe("[!<note>] Decided");
  expect(plainMarks("plain words", [])).toEqual({ text: "plain words", marks: [] });
});
