// The outline and the counts come from the page's own document: an embedded
// page's headings and words are not the page's, a heading inside a toggle is,
// and the number of a heading is what `showHeading` takes to find it again.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { outlineOf, wordsOfPage } from "./page-outline";

const editor = useTestEditor({ links: { pages: () => [{ title: "Other" }], open: () => {} } });

describe("the page's outline and words", () => {
  it("lists levels 1 to 3 in order, with the nth of each text counting every level", () => {
    editor.open("# Plan\n\n## Notes\n\n#### Notes\n\n## Notes\n\n##### Deep\n\n###   \n");
    expect(outlineOf(editor.doc)).toEqual([
      { level: 1, text: "Plan", nth: 1 },
      { level: 2, text: "Notes", nth: 1 },
      { level: 2, text: "Notes", nth: 3 },
    ]);
  });

  it("reaches a heading inside a toggle and leaves out what an embed shows", () => {
    editor.open("# Top\n\n<details>\n<summary>More</summary>\n\n## Inside\n\nWords in the toggle.\n\n</details>\n\n![[Other]]\n\nLast words.\n");
    expect(outlineOf(editor.doc).map((h) => h.text)).toEqual(["Top", "Inside"]);
    const words = wordsOfPage(editor.doc);
    expect(words).toContain("Words in the toggle.");
    expect(words).toContain("Last words.");
    expect(words.split("\n").every((line) => !line.includes("Other"))).toBe(true);
  });
});
