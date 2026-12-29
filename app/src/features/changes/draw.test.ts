// What changed is drawn in the page and never becomes part of it.

import { undoDepth } from "@milkdown/kit/prose/history";
import { afterEach, describe, expect, it } from "vitest";

import { useTestEditor } from "../../test/editor";
import { drawChanges, drawnChanges, showChange } from "./draw";
import { textChanges } from "./text-changes";

const PAGE = `# Plan

First we read the paper.

| Name | Place |
| ---- | ----- |
| Ada  | London |
| Bob  | Rome |

- One
- Two
  - Inner words here
- Three

> [!note] Keep
> The callout says this.

<!-- columns -->

Left side text

<!-- column -->

Right side text

<!-- /columns -->

\`\`\`js
const a = 1;
let b = 2;
\`\`\`

The last line of the page.
`;

const editor = useTestEditor();
const all = (selector: string) => [...editor.view.dom.querySelectorAll(selector)].map((el) => el.textContent);

/** Opens one of the two and draws; what the page would write must stay the same bytes. */
function draw(before: string, after: string, shows: "before" | "after") {
  editor.open(shows === "after" ? after : before);
  const { doc } = editor;
  const { selection } = editor.view.state;
  const depth = undoDepth(editor.view.state);
  const changes = textChanges(before, after);
  drawChanges(editor.view, editor.ctx, { all: changes, shows });
  expect(editor.doc).toBe(doc);
  expect(editor.view.state.selection.eq(selection)).toBe(true);
  expect(undoDepth(editor.view.state)).toBe(depth);
  expect(editor.save()).toBe(shows === "after" ? after : before);
  expect(drawnChanges(editor.view).map(({ id }) => id)).toEqual(expect.arrayContaining(changes.changes.map(({ id }) => id)));
  // A long list goes on being drawn a little later.
  if (changes.changes.length < 10) for (const { element } of drawnChanges(editor.view)) expect(element).not.toBeNull();
  return changes;
}

afterEach(() => drawChanges(editor.view, editor.ctx, null));

const WORDS: [string, string, string, string, string][] = [
  ["a paragraph", "read the paper", "read the book", "paper", "book"],
  ["a table cell", "| Rome |", "| Paris |", "Rome", "Paris"],
  ["a nested list item", "Inner words here", "Inner letters here", "words", "letters"],
  ["a callout", "says this", "says that", "this", "that"],
  ["a column", "Right side text", "Right edge text", "side", "edge"],
  ["a code block", "let b = 2;", "let b = 3;", "2", "3"],
];

describe.each(["after", "before"] as const)("the page shows what is %s", (shows) => {
  it.each(WORDS)("words in %s", (_where, was, now, gone, come) => {
    draw(PAGE, PAGE.replace(was, now), shows);
    expect(all("del.is-removed")).toEqual([gone]);
    expect(all("ins.is-added")).toEqual([come]);
    // Words that are not on the page are not in its text.
    expect(editor.doc.textContent).toContain(shows === "after" ? come : gone);
  });

  it("a block that is new and one that is gone", () => {
    const after = PAGE.replace("First we read the paper.\n\n", "").replace("The last line", "A whole new thought.\n\nThe last line");
    draw(PAGE, after, shows);
    expect(all(".changes-block.is-removed")).toEqual(["First we read the paper."]);
    expect(all(".changes-block.is-added")).toEqual(["A whole new thought."]);
    expect(all(".changes-block.is-changed")).toEqual([]);
  });

  it("rows and columns of a table", () => {
    draw(PAGE, PAGE.replace("| Ada  | London |\n", ""), shows);
    expect(all("tr.is-removed")).toEqual(["AdaLondon"]);
    draw(PAGE, PAGE.replace(/\| Place \|\n.*\n.*\n.*\n/, "| Year | Place |\n| -- | -- | -- |\n| Ada  | 1815 | London |\n| Bob  | 1900 | Rome |\n"), shows);
    expect(all(":is(td, th).is-added")).toEqual(["Year", "1815", "1900"]);
  });

  it("an item that is new, between the others", () => {
    draw(PAGE, PAGE.replace("- Three", "- Two and a half\n- Three"), shows);
    expect(all(".changes-block.is-added")).toEqual(["Two and a half"]);
    expect(editor.view.dom.querySelector(".changes-block.is-added")!.closest("ul")).not.toBeNull();
  });

  it("the same words, looking otherwise", () => {
    const now = shows === "after" ? "Now" : "Becomes";
    draw(PAGE, PAGE.replace("First we read", "First **we** read"), shows);
    expect(all(".changes-note")).toEqual(["Formatting"]);
    draw(PAGE, PAGE.replace("The last line", "## The last line"), shows);
    expect(all(".changes-note")).toEqual([`${now} heading 2`]);
    draw("- [ ] Call\n", "- [x] Call\n", shows);
    expect(all(".changes-note")).toEqual(["Ticked"]);
    draw("[here](https://a.org)\n", "[here](https://b.org)\n", shows);
    expect(all(".changes-note")).toEqual(["Other address"]);
    expect(all("ins, del")).toEqual([]);
  });

  it("a block that moved", () => {
    draw(PAGE, `The last line of the page.\n\n${PAGE.replace("The last line of the page.\n", "")}`, shows);
    expect(all(".changes-note")).toEqual(["Moved"]);
    expect(all(".is-removed, .is-added")).toEqual([]);
  });
});

it("a page with addresses, footnotes and HTML between its blocks", () => {
  const page = "See [one][a].\n\n[a]: https://a.org\n\nMore[^1] text.\n\n[^1]: A note.\n\n<!-- hidden -->\n\nAn end to it.\n";
  draw(page, page.replace("An end", "The end").replace("More", "Less"), "after");
  expect(all("del")).toEqual(["More", "An"]);
});

it("shows one change as the current one, and follows what is typed", () => {
  const { changes } = draw(PAGE, PAGE.replace("the paper", "the book").replace("last line", "final line"), "after");
  expect(showChange(editor.view, changes[1]!.id)).toBe(true);
  expect(all(".is-current-change")).toEqual(["The lastfinal line of the page."]);
  expect(showChange(editor.view, "none")).toBe(false);
  editor.caret("Plan").type("Our ");
  expect(all("del")).toEqual(["paper", "last"]);
  expect(all("ins")).toEqual(["book", "final"]);
  expect(editor.save()).toContain("# Our Plan\n\nFirst we read the book.");
  editor.open("Another page.\n");
  expect(all(".changes-block, ins, del")).toEqual([]);
});

it("puts one thing beside each change, made once", () => {
  let made = 0;
  editor.open(PAGE);
  const all = textChanges(PAGE, PAGE.replace("- Two", "- Too"));
  const beside = () => {
    made++;
    return document.createElement("button");
  };
  drawChanges(editor.view, editor.ctx, { all, shows: "before", beside });
  drawChanges(editor.view, editor.ctx, { all, shows: "before", beside });
  expect(made).toBe(1);
  expect(editor.view.dom.querySelectorAll(".changes-beside button")).toHaveLength(1);
});

it("a long list of changes is all there, in the order of the page", () => {
  const lines = Array.from({ length: 300 }, (_, i) => `Line ${i} of a long page.`);
  const before = `${lines.join("\n\n")}\n`;
  const { changes } = draw(before, before.replace(/of a long/g, "in a long"), "after");
  expect(drawnChanges(editor.view)).toHaveLength(changes.length);
  expect(showChange(editor.view, changes.at(-1)!.id)).toBe(true);
  expect(all("ins")).toHaveLength(300);
});
