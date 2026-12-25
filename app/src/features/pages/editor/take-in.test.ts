// The page that is open takes in what its file says now: only what differs is
// changed, so the caret stays in the word it is in, undo goes on, and what is on
// the page alone (an empty line, a space at its end) is not taken away. What is
// saved afterwards is the file, byte for byte.

import { undo } from "@milkdown/kit/prose/history";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { markdownFixtures } from "../../../test/fixtures";
import { splitFrontmatter } from "../markdown/frontmatter";
import { SAMPLE_PAGE } from "../sample-page";

const editor = useTestEditor();
const PAGE = "# Plan\n\nThe quick brown fox\n\n- [ ] one\n- [ ] two\n- [ ] three\n\nThe last line\n";

const focused = () => vi.spyOn(editor.view, "hasFocus").mockReturnValue(true);
/** The text left and right of the caret, in its own line. */
const around = () => {
  const { $head } = editor.view.state.selection;
  return `${$head.parent.textBetween(0, $head.parentOffset)}|${$head.parent.textBetween($head.parentOffset, $head.parent.content.size)}`;
};

describe("a page that takes in its file", () => {
  it.each([
    ["a line added at the end", `${PAGE}\nAdded by an agent\n`],
    ["a line added above", PAGE.replace("# Plan\n", "# Plan\n\nAdded by an agent\n")],
    ["another line changed", PAGE.replace("The last line", "The very last line")],
    ["a to-do ticked and one added", PAGE.replace("[ ] two", "[x] two").replace("- [ ] three", "- [ ] two and a half\n- [ ] three")],
    ["a heading made smaller", PAGE.replace("# Plan", "## The plan")],
    ["lines taken away", PAGE.replace("- [ ] one\n- [ ] two\n- [ ] three\n\n", "")],
    ["the words before and after changed", PAGE.replace("The quick brown", "A very quick brown").replace("fox", "foxes run")],
  ])("%s: the caret stays in its word, and typing goes on there", (_what, now) => {
    editor.open(PAGE).caret("own fox");
    editor.show(now);
    expect(around()).toMatch(/quick br\|own fox/);
    expect(editor.save()).toBe(now);
    editor.type("X");
    expect(editor.save()).toBe(now.replace("brown", "brXown"));
  });

  it("the caret stays in its to-do when others change", () => {
    editor.open(PAGE).caret("wo");
    const now = PAGE.replace("[ ] one", "[x] one").replace("three", "four").replace("# Plan\n", "# Plan\n\nNew\n");
    editor.show(now);
    expect(around()).toBe("t|wo");
    expect(editor.save()).toBe(now);
  });

  it("a link renamed in the line being written leaves the caret between the words", () => {
    editor.open("See [[Alpha]] for more, and [[Alpha]] again\n").caret("re, and");
    editor.show("See [[Beta]] for more, and [[Beta]] again\n");
    expect(around()).toBe(" for mo|re, and  again".replace(" for", "See  for"));
    expect(editor.save()).toBe("See [[Beta]] for more, and [[Beta]] again\n");
  });

  it("a space at the end of the line stays, and the line under it that is still empty", () => {
    const spy = focused();
    editor.open("First\n\nSecond\n").caret("First", true).type(" more ");
    editor.show("First more\n\nSecond\n\nAdded\n");
    expect(around()).toBe("First more |");
    editor.type("words");
    expect(editor.save()).toBe("First more words\n\nSecond\n\nAdded\n");

    editor.open("First\n").caret("First", true).press("Enter");
    editor.show("First\n\nAdded\n");
    expect(around()).toBe("|");
    editor.type("Mine");
    expect(editor.save()).toBe("First\n\nMine\n\nAdded\n");
    spy.mockRestore();
  });

  it("undo takes back what was typed before, and not what came from the file", () => {
    editor.open(PAGE).caret("The last line", true).type(", typed");
    const typed = PAGE.replace("last line", "last line, typed");
    expect(editor.save()).toBe(typed);
    editor.show(typed.replace("# Plan", "# Plans"));
    editor.run(undo);
    expect(editor.save()).toBe(PAGE.replace("# Plan", "# Plans"));
  });

  it("an empty page is filled, and a page is emptied", () => {
    editor.open("").show("Filled\n");
    expect(editor.doc.childCount).toBe(1);
    expect(editor.save()).toBe("Filled\n");
    editor.show("");
    expect(editor.save()).toBe("");
  });

  // One in five of the fixtures: a page is taken apart several times for each.
  const BODIES = [SAMPLE_PAGE, PAGE, ...markdownFixtures().filter((_, i) => i % 5 === 0).map((f) => splitFrontmatter(f.text).body)];
  it.each(BODIES.map((body, i) => [i, body] as const))("any page in place of any other is saved as its file has it: %i", (i, body) => {
    const lines = body.split(/(?<=\n)/);
    // Another page, the page without some of its lines, with some twice, and as it was.
    const others = [BODIES[(i + 1) % BODIES.length]!, lines.filter((_, n) => n % 5 !== 3).join(""), lines.flatMap((line, n) => (n % 7 === 2 ? [line, line] : [line])).join(""), body];
    editor.open(body);
    for (const other of others) expect(editor.show(other).save()).toBe(other);
  });
});

describe("the block being written in", () => {
  it("is known by its place in the text, and in a list it is the item alone", () => {
    const body = "Text\n\n- one\n- two\n- three\n\nEnd\n";
    editor.open(body);
    const written = () => {
      const { from, to } = editor.note.caretBlock()!;
      return body.slice(from, to);
    };
    editor.caret("two");
    expect(written()).toContain("two");
    expect(written()).not.toMatch(/one|three/);
    editor.caret("End");
    expect(written()).toBe("End");
    expect(editor.note.blocksAt([0, body.indexOf("End")]).map((el) => el.textContent)).toEqual(["Text", "End"]);
  });
});
