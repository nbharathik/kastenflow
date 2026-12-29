// What the writing keys do in every kind of block, as one table. `^` is the
// caret, before the key and after it; docs/writing-keys.md says the same in words.
// "the browser" means that the key is left to it: one letter gone, one line up.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import { foldAt } from "../blocks/folds";
import { BlockRangeSelection } from "./block-range";
import { isPassing } from "./pass-blocks";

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
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, shiftKey: held.includes("Shift"), altKey: held.includes("Alt"), ctrlKey: held.includes("Ctrl") });
  view.dom.dispatchEvent(event);
  if (!event.defaultPrevented) return "the browser";
  const { selection } = view.state;
  if (selection instanceof NodeSelection) return `selects the ${selection.node.type.name}`;
  if (selection instanceof BlockRangeSelection) return `selects ${selection.blocks().length} blocks`;
  if (!selection.empty) return `selects "${view.state.doc.textBetween(selection.from, selection.to)}"`;
  view.dispatch(view.state.tr.insertText(CARET));
  return show(editor.save());
}

const COLUMNS = (left: string, right: string) => ["<!-- columns -->", ...(left ? [left] : []), "<!-- column -->", ...(right ? [right] : []), "<!-- /columns -->"].join("\n\n");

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
    ["o^ne\n\ntwo", "Ctrl+a", 'selects "one"'],
    ["one\n\n^\n\ntwo", "Ctrl+a", "selects 3 blocks"],
    ...["Home", "End", "PageUp", "PageDown"].map((key): Row => ["o^ne", key, "the browser"]),
  ],
  "text beside a block without text": [
    ["one^\n\n---\n\ntwo", "ArrowRight", "selects the hr"],
    ["one\n\n---\n\n^two", "ArrowLeft", "selects the hr"],
    ["one^\n\n![a](b.png)\n\ntwo", "ArrowRight", "selects the image-block"],
    ["one\n\n![a](b.png)\n\n^two", "ArrowLeft", "selects the image-block"],
    ["one^\n\n![[Page]]\n\ntwo", "ArrowRight", "selects the paragraph"],
    ["one\n\n![[Page]]\n\n^two", "ArrowLeft", "selects the paragraph"],
    ["one^\n\n$$\ny\n$$\n\ntwo", "ArrowRight", "selects the math_block"],
    ["- one\n- two^\n\n---", "ArrowRight", "selects the hr"],
    ["- one^\n- two\n\n---", "ArrowRight", "the browser"],
    ["o^ne\n\n![[Page]]", "ArrowRight", "the browser"],
    ["one^\n\ntwo", "ArrowRight", "the browser"],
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
    [TOGGLE("one", "body", "^"), "Enter", `${TOGGLE("one", "body")}\n\n^`],
    [TOGGLE("one^", "body"), "Tab", TOGGLE("one^", "body")],
    [TOGGLE("one^", "body"), "Escape", "selects the toggle"],
    [TOGGLE("one", "body^"), "Escape", "selects the paragraph"],
    [TOGGLE("on^e", "body"), "Ctrl+a", 'selects "one"'],
  ],
  "a toggle in a toggle": [
    [TOGGLE("one", TOGGLE("two^", "body")), "Enter", TOGGLE("one", TOGGLE("two", "^", "body"))],
    [TOGGLE("one", TOGGLE("^two", "body")), "Backspace", TOGGLE("one", "^two", "body")],
    [TOGGLE("one", TOGGLE("two", "body", "^")), "Enter", TOGGLE("one", TOGGLE("two", "body"), "^")],
    [TOGGLE("one", TOGGLE("two^", "body")), "Escape", "selects the toggle"],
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
  "columns": [
    [COLUMNS("one^", "two"), "Enter", COLUMNS("one\n\n^", "two")],
    [COLUMNS("one", "^two"), "Backspace", COLUMNS("one", "^two")],
    [COLUMNS("one^", "two"), "Delete", COLUMNS("one^", "two")],
    [COLUMNS("one^", "two"), "Tab", COLUMNS("one^", "two")],
    [COLUMNS("one^", "two"), "Escape", "selects the paragraph"],
    [COLUMNS("one^", "two"), "Alt+Shift+ArrowRight", COLUMNS("", "one^\n\ntwo")],
  ],
  "a formula on its own": [
    ["$$\ny^\n$$", "Enter", "$$\ny\n^\n$$"],
    ["$$\ny^\n$$", "Tab", "$$\ny^\n$$"],
    ["$$\ny^\n$$", "Escape", "selects the math_block"],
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
    [TABLE("a^a", "b"), "Ctrl+a", 'selects "aa"'],
    [TABLE("^", "b"), "Ctrl+a", "selects the table"],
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

describe("the arrows and Esc, with a block picked", () => {
  const picked = () => {
    const { selection } = editor.view.state;
    return selection instanceof NodeSelection ? selection.node.textContent : null;
  };

  it("go from block to block, and Esc goes back into the text", () => {
    editor.open("one\n\n- two\n\nthree\n").caret("three");
    const steps: (string | null)[] = [];
    for (const key of ["Escape", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowDown", "Escape"]) {
      editor.press(key);
      steps.push(picked());
    }
    expect(steps).toEqual(["three", "two", "one", "one", "two", null]);
    expect(editor.type("!").save()).toBe("one\n\n- two!\n\nthree\n");
  });

  it("Tab is the browser's with a block picked, so that it leaves the text", () => {
    editor.open("- one\n- two\n").caret("two").press("Escape");
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    editor.view.dom.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(editor.save()).toBe("- one\n- two\n");
  });

  it("types after a formula that the arrows picked, never in its place", () => {
    editor.open("so $x$ it\n");
    const at = findText(editor.doc, "so ") + 3;
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, at)));
    editor.press("ArrowRight");
    expect(editor.view.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.type("!").save()).toBe("so $x$! it\n");
  });
});

describe("Ctrl+A, again and again", () => {
  const all = (page: string, at: string) => {
    editor.open(page).caret(at);
    const steps: string[] = [];
    for (let i = 0; i < 4; i++) {
      editor.press("a", { ctrlKey: true });
      const { selection, doc } = editor.view.state;
      steps.push(selection instanceof BlockRangeSelection ? `${selection.blocks().length} blocks` : selection instanceof NodeSelection ? selection.node.type.name : doc.textBetween(selection.from, selection.to));
    }
    return steps;
  };

  it("takes the text of the block, then the page; from a cell the table in between", () => {
    expect(all("one\n\n---\n\ntwo\n", "two")).toEqual(["two", "3 blocks", "3 blocks", "3 blocks"]);
    expect(all(`${TABLE("a", "b")}\n\none\n`, "c")).toEqual(["c", "table", "2 blocks", "2 blocks"]);
    expect(all(`${TOGGLE("one", "body")}\n\ntwo\n`, "one")).toEqual(["one", "2 blocks", "2 blocks", "2 blocks"]);
  });

  it("lets go with Esc, with the caret where it was", () => {
    all("one\n\ntwo\n\nthree\n", "ne");
    expect(editor.press("Escape").type("!").save()).toBe("o!ne\n\ntwo\n\nthree\n");
  });

  it("removes the page's blocks with Delete, and one undo brings the same bytes back", () => {
    const page = `* one\n* two\n\n${TABLE("a", "b")}\n`;
    all(page, "one");
    expect(editor.press("Delete").save().trim()).toBe("");
    expect(editor.press("z", { ctrlKey: true }).save()).toBe(page);
  });
});

/** Folds the toggle whose title is `title`. */
function fold(title: string): void {
  const at = editor.doc.resolve(findText(editor.doc, title)).before(-1);
  foldAt(at, editor.view)!.set(false);
}

describe("the blocks the arrows go to, with a block picked", () => {
  const PAGE = ["one", "- two\n  - three", TOGGLE("four", "five", TOGGLE("six", "seven")), "> quote", COLUMNS("left", "right"), TABLE("a", "b"), "![[Page]]", "last"].join("\n\n") + "\n";
  const walk = (key: string, times: number) => {
    const seen: string[] = [];
    for (let i = 0; i < times; i++) {
      const { selection } = editor.press(key).view.state;
      expect(selection).toBeInstanceOf(NodeSelection);
      const { node } = selection as NodeSelection;
      seen.push(node.type.name === "paragraph" ? node.textContent || "embed" : `${node.type.name} ${node.firstChild!.textContent}`);
    }
    return seen;
  };
  const SEEN = ["list_item two", "list_item three", "toggle four", "five", "toggle six", "seven", "blockquote quote", "left", "right", "table ab", "embed", "last"];

  it("are the ones seen, in and out of lists, toggles and columns", () => {
    editor.open(PAGE).caret("one").press("Escape");
    expect(walk("ArrowDown", SEEN.length)).toEqual(SEEN);
    // At the end it stays.
    expect(walk("ArrowDown", 1)).toEqual(["last"]);
    expect(walk("ArrowUp", SEEN.length)).toEqual([...SEEN.slice(0, -1).reverse(), "one"]);
    expect(editor.save()).toBe(PAGE);
  });

  it("are not the ones folded away", () => {
    editor.open(PAGE).caret("one");
    fold("four");
    editor.press("Escape");
    expect(walk("ArrowDown", 4)).toEqual(["list_item two", "list_item three", "toggle four", "blockquote quote"]);
    expect(walk("ArrowUp", 1)).toEqual(["toggle four"]);
  });

  it("take Shift, Space, letters, Enter, Delete and Ctrl+D", () => {
    editor.open("one\n\n- two\n- three\n").caret("two").press("Escape");
    expect(editor.press(" ").press("x").save()).toBe("one\n\n- two\n- three\n");
    expect(editor.press("d", { ctrlKey: true }).save()).toBe("one\n\n- two\n- two\n- three\n");
    editor.press("Escape").press("ArrowDown", { shiftKey: true });
    expect(editor.press("Backspace").save()).toBe("one\n\n- two\n");
    editor.open(TOGGLE("one", "body") + "\n").caret("body").press("Escape");
    expect(editor.press("Delete").save()).toBe("<details open>\n<summary>one</summary>\n\n</details>\n");
    editor.open(COLUMNS("left", "right") + "\n").caret("left").press("Escape");
    expect(editor.press("Backspace").save()).toBe(COLUMNS("", "right") + "\n");
  });
});

describe("a block without text, passed by the arrows", () => {
  const caret = () => {
    const { selection } = editor.view.state;
    return selection instanceof TextSelection ? show(selection.$from.parent.textBetween(0, selection.$from.parentOffset) + CARET + selection.$from.parent.textContent.slice(selection.$from.parentOffset)) : "picked";
  };

  it("lets the next press go on into the text, up and down", () => {
    for (const block of ["---", "![a](b.png)", "![[Page]]", "$$\ny\n$$"]) {
      editor.open(`one\n\n${block}\n\n${block}\n\ntwo\n`).caret("one", true);
      const seen: string[] = [];
      for (const key of ["ArrowRight", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowUp", "ArrowUp"]) {
        editor.press(key);
        seen.push(caret());
      }
      expect(seen).toEqual(["picked", "picked", "^two", "picked", "picked", "one^"]);
      expect(isPassing(editor.view.state)).toBe(false);
    }
  });

  it("is never typed over, and Enter gives a line below it", () => {
    for (const block of ["---", "![a](b.png)", "![[Page]]"]) {
      const page = `one\n\n${block}\n\ntwo\n`;
      editor.open(page).caret("one", true).press("ArrowRight");
      expect(editor.press("x").press(" ").save()).toBe(page);
      expect(editor.press("Enter").type("new").save()).toBe(`one\n\n${block}\n\nnew\n\ntwo\n`);
    }
  });

  it("keeps the caret out of a folded body", () => {
    editor.open(`${TOGGLE("one", "body")}\n\n---\n\ntwo\n`).caret("two");
    fold("one");
    expect(editor.press("ArrowLeft").view.state.selection).toBeInstanceOf(NodeSelection);
    editor.press("ArrowUp");
    expect(caret()).toBe("one^");
  });
});

describe("Alt+Shift+Up and Down at the first or last place", () => {
  const UP = "ArrowUp";
  const DOWN = "ArrowDown";
  const LIST = "- two\n- three";
  it.each<Row>([
    [`one\n\n${LIST}`, `two ${UP}`, "- two\n\none\n\n- three"],
    [`${LIST}\n\none`, `three ${DOWN}`, "- two\n\none\n\n- three"],
    [LIST, `two ${UP}`, LIST],
    [LIST, `three ${DOWN}`, LIST],
    ["- one\n  - two\n- three", `two ${UP}`, "- two\n- one\n- three"],
    ["- one\n  - two\n- three", `two ${DOWN}`, "- one\n- two\n- three"],
    ["1. one\n2. two\n   - [x] three", `three ${DOWN}`, "1. one\n2. two\n3. [x] three"],
    [TOGGLE("one", "two", "three"), `two ${UP}`, `two\n\n${TOGGLE("one", "three")}`],
    [TOGGLE("one", "two", "three"), `three ${DOWN}`, `${TOGGLE("one", "two")}\n\nthree`],
    [TOGGLE("one", "two"), `two ${DOWN}`, "<details open>\n<summary>one</summary>\n\n</details>\n\ntwo"],
    [`- zero\n\n${TOGGLE("one", LIST)}`, `two ${UP}`, `- zero\n- two\n\n${TOGGLE("one", "- three")}`],
    [TOGGLE("one", TOGGLE("two", "three")), `two ${UP}`, `${TOGGLE("two", "three")}\n\n<details open>\n<summary>one</summary>\n\n</details>`],
    ["> [!tip] one\n> two\n>\n> three", `two ${UP}`, "two\n\n> [!tip] one\n> three"],
    [COLUMNS("one", "two"), `one ${UP}`, `one\n\n${COLUMNS("", "two")}`],
    [COLUMNS("one", "two"), `one ${DOWN}`, `${COLUMNS("", "two")}\n\none`],
    [COLUMNS("one\n\nmore", "two"), `more ${DOWN}`, `${COLUMNS("one", "two")}\n\nmore`],
  ])("%j, %s", (page, press, then) => {
    const [text, key] = press.split(" ") as [string, string];
    editor.open(`${page}\n`).caret(text, true).press(key, { altKey: true, shiftKey: true });
    const saved = editor.save();
    expect(saved).toBe(`${then}\n`);
    // The caret came along, the file reads as the page shows, and one undo is the old file.
    const { $from } = editor.view.state.selection;
    expect($from.parent.textContent.slice(0, $from.parentOffset)).toBe(text);
    if (saved !== `${page}\n`) editor.press("z", { ctrlKey: true });
    expect(editor.save()).toBe(`${page}\n`);
    expect(editor.open(saved).save()).toBe(saved);
  });

  it("takes several blocks along", () => {
    editor.open(`${TOGGLE("one", "two", "three", "four")}\n`).caret("three").press("Escape").press(DOWN, { shiftKey: true }).press(DOWN, { ctrlKey: true, shiftKey: true });
    expect(editor.save()).toBe(`${TOGGLE("one", "two")}\n\nthree\n\nfour\n`);
    expect(editor.view.state.selection).toBeInstanceOf(BlockRangeSelection);
  });
});
