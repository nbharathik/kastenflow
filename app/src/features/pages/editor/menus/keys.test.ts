// What the writing keys do in every kind of block, as one table. `^` is the
// caret, before the key and after it; docs/writing-keys.md says the same in words.
// "the browser" means that the key is left to it: one letter gone, one line up.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
const CARET = "\u2038";
const show = (text: string) => text.replaceAll(CARET, "^").trimEnd();

/** Opens `page` with the caret at its `^`, presses `key`, and tells what the page is then. */
function press(page: string, key: string): string {
  editor.open(`${page.replace("^", CARET)}\n`);
  const at = findText(editor.doc, CARET);
  const { view } = editor;
  view.dispatch(view.state.tr.delete(at, at + 1));
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
  const [name, ...held] = key.split("+").reverse() as [string, ...string[]];
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, shiftKey: held.includes("Shift"), ctrlKey: held.includes("Ctrl") });
  view.dom.dispatchEvent(event);
  if (!event.defaultPrevented) return "the browser";
  const { selection } = view.state;
  if (selection instanceof NodeSelection) return `selects the ${selection.node.type.name}`;
  view.dispatch(view.state.tr.insertText(CARET));
  return show(editor.save());
}

type Row = [page: string, key: string, then: string];

const TOGGLE = (title: string, ...body: string[]) => ["<details open>", `<summary>${title}</summary>`, "", ...body.flatMap((line) => [line, ""]), "</details>"].join("\n");
const TABLE = (a: string, b: string, c = "c", d = "d") => `| ${a} | ${b} |\n| --- | --- |\n| ${c} | ${d} |`;

const KEYS: Record<string, Row[]> = {
  "text": [
    ["one^ two", "Enter", "one\n\n^ two"],
    ["one^ two", "Shift+Enter", "one\\\n^ two"],
    ["one\n\n^two", "Backspace", "one^two"],
    ["o^ne", "Backspace", "the browser"],
    ["one^\n\ntwo", "Delete", "one^two"],
    ["one^", "Tab", "one^"],
    ["one^", "Shift+Tab", "one^"],
    ["one^", "Escape", "selects the paragraph"],
    ["one\n\n---\n\n^two", "Backspace", "selects the hr"],
  ],
  "a heading": [
    ["## one^ two", "Enter", "## one\n\n## ^ two"],
    ["## one^", "Enter", "## one\n\n^"],
    ["## one^", "Shift+Enter", "## one\n\n^"],
    ["text\n\n## ^one", "Enter", "text\n\n## ^one"],
    ["## ^one", "Backspace", "^one"],
    ["text\n\n## ^one", "Backspace", "text\n\n^one"],
    ["## one^\n\ntwo", "Delete", "## one^two"],
    ["## one^", "Tab", "## one^"],
    ["## one^", "Escape", "selects the heading"],
  ],
  "a list": [
    ["- one^ two", "Enter", "- one\n- ^ two"],
    ["- one^", "Enter", "- one\n- ^"],
    ["- one^", "Shift+Enter", "- one\\\n  ^"],
    ["- one\n- ^", "Enter", "- one\n\n^"],
    ["- one\n  - two\n  - ^", "Enter", "- one\n  - two\n- ^"],
    ["- one\n- ^two", "Tab", "- one\n  - ^two"],
    ["- ^one", "Tab", "- ^one"],
    ["- one\n  - ^two", "Shift+Tab", "- one\n- ^two"],
    ["- one\n  - ^two", "Backspace", "- one\n- ^two"],
    ["- one\n- ^two", "Backspace", "- one\n\n^two"],
    ["- ^one\n- two", "Backspace", "^one\n\n- two"],
    ["- one^\n- two", "Delete", "- one^two"],
    ["- one^\n  - two\n  - three", "Delete", "- one^two\n  - three"],
    ["- one^\n- two\n  - three", "Delete", "- one^two\n  - three"],
    ["- one^", "Escape", "selects the list_item"],
  ],
  "a numbered list": [
    ["1. one^\n2. two", "Enter", "1. one\n2. ^\n3. two"],
    ["1. one\n2. ^two\n3. three", "Backspace", "1. one\n\n^two\n\n1. three"],
  ],
  "a to-do": [
    ["- [ ] one^", "Enter", "- [ ] one\n- [ ] ^"],
    ["- [x] one^", "Enter", "- [x] one\n- [ ] ^"],
    ["- [x] ^one", "Enter", "- [ ]\n- [x] ^one"],
    ["- [ ] one\n- [ ] ^", "Enter", "- [ ] one\n\n^"],
    ["- [ ] ^one", "Backspace", "^one"],
    ["- [ ] one\n- [ ] ^two", "Tab", "- [ ] one\n  - [ ] ^two"],
    ["- [ ] one^", "Ctrl+Enter", "- [x] one^"],
  ],
  "a toggle": [
    [TOGGLE("one^ two", "body"), "Enter", TOGGLE("one", "^ two", "body")],
    [TOGGLE("one^", "body"), "Shift+Enter", TOGGLE("one", "^", "body")],
    [TOGGLE("^one", "body"), "Backspace", "^one\n\nbody"],
    [TOGGLE("one^", "body"), "Delete", TOGGLE("one^body")],
    [TOGGLE("one", "^body"), "Backspace", TOGGLE("one^", "body")],
    [TOGGLE("one", "body", CARET.replace(CARET, "^")), "Enter", `${TOGGLE("one", "body")}\n\n^`],
    [TOGGLE("one^", "body"), "Tab", TOGGLE("one^", "body")],
    [TOGGLE("one^", "body"), "Escape", "selects the toggle"],
    [TOGGLE("one", "body^"), "Escape", "selects the paragraph"],
  ],
  "a callout": [
    ["> [!tip] one^\n> body", "Enter", "> [!tip] one\n> ^\n>\n> body"],
    ["> [!tip] ^one\n> body", "Backspace", "> [!tip]\n> ^one\n>\n> body"],
    ["> [!tip] one\n> ^body", "Backspace", "> [!tip] one^\n> body"],
    ["> [!tip]\n> one^", "Enter", "> [!tip]\n> one\n>\n> ^"],
    ["> [!tip]\n> ^one", "Backspace", "^one"],
    ["> [!tip]\n> one^", "Escape", "selects the paragraph"],
  ],
  "a quote": [
    ["> one^", "Enter", "> one\n>\n> ^"],
    ["> one\n>\n> ^", "Enter", "> one\n\n^"],
    ["> ^one", "Backspace", "^one"],
    ["> one^", "Shift+Enter", "> one\\\n> ^"],
    ["> one^", "Escape", "selects the blockquote"],
  ],
  "a table": [
    [TABLE("a^", "b"), "Tab", TABLE("a", "b^")],
    [TABLE("a", "b^"), "Tab", TABLE("a", "b", "c^")],
    [TABLE("a", "b", "^c"), "Shift+Tab", TABLE("a", "b^")],
    [TABLE("a", "b", "c^"), "Shift+Enter", TABLE("a", "b", "c<br>^")],
    [TABLE("a", "b", "^c"), "Backspace", TABLE("a", "b", "^c")],
    [TABLE("a", "b", "c^"), "Delete", TABLE("a", "b", "c^")],
    [TABLE("a^", "b"), "Enter", TABLE("a", "b", "c^")],
    [TABLE("a", "b", "c^"), "Enter", `${TABLE("a", "b")}\n\n^`],
    [TABLE("a", "b", "c^"), "Escape", "selects the table"],
    [TABLE("a", "b", "c", "d^"), "Tab", `${TABLE("a", "b")}\n| ^ |  |`],
  ],
};

for (const [place, rows] of Object.entries(KEYS)) {
  describe(`keys in ${place}`, () => {
    it.each(rows)("%j, %s", (page, key, then) => {
      expect(press(page, key)).toBe(then);
    });
  });
}

describe("Backspace in a list, again and again", () => {
  it("takes the item out a level at a time, then makes it text, then joins it to the line above", () => {
    editor.open("- one\n  - two\n    - three\n").caret("three");
    const steps: string[] = [];
    for (let i = 0; i < 3; i++) steps.push(editor.press("Backspace").save());
    expect(steps).toEqual(["- one\n  - two\n  - three\n", "- one\n  - two\n- three\n", "- one\n  - two\n\nthree\n"]);
  });
});
