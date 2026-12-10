// A toggle's title is written inside `<summary>` in the file. Closing tags
// typed into the title must not end the title or the toggle there.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { toggleOpener } from "./toggle";

const editor = useTestEditor();

const BODY = "<details>\n<summary>Title</summary>\n\nInside.\n\n</details>\n\nAfter.\n";

const retitle = (summary: string) => {
  const { view } = editor;
  view.dispatch(view.state.tr.setNodeMarkup(0, undefined, { ...view.state.doc.child(0).attrs, summary }));
};

describe("a toggle's title with tags in it", () => {
  it("never writes a closing tag that ends the title or the toggle", () => {
    for (const bad of ["a</summary>b", "x</details>y", "p</SUMMARY ><b>q", "<details open>r", "<script>alert(1)</script>"]) {
      const opener = toggleOpener({ open: false, summary: bad });
      expect(opener.match(/<\/summary>/gi)?.length, bad).toBe(1);
      expect(opener.split("\n")).toHaveLength(2);
      expect(opener.slice("<details>\n<summary>".length, -"</summary>".length)).not.toMatch(/<\/?(summary|details|script)/i);
    }
  });

  it("leaves a title with ordinary markup alone, byte for byte", () => {
    expect(toggleOpener({ open: true, summary: "A <b>bold</b> &amp; plain title" })).toBe("<details open>\n<summary>A <b>bold</b> &amp; plain title</summary>");
  });

  it("reopens as the same toggle with the same body after a title with a closing tag was typed", () => {
    editor.open(BODY);
    retitle("a</summary>b</details>c");
    const saved = editor.save();
    editor.open(saved);
    expect(editor.types()).toEqual(["toggle", "paragraph"]);
    expect(editor.doc.child(0).textContent).toContain("Inside.");
    expect(editor.doc.child(1).textContent).toBe("After.");
  });
});
