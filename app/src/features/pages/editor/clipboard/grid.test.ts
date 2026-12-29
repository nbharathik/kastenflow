// Cells pasted into a table fill it from the caret's cell on; nothing of what
// is pasted is left out, and one undo brings back what was there.

import { undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
// jsdom has no ClipboardEvent, which the editor asks for.
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => void vi.unstubAllGlobals());

const TABLE = "| a | b |\n| - | :-: |\n| one | two |\n| x | y |\n";
const sheet = (...rows: string[][]) => `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</table>`;

function paste(data: { html?: string; text?: string }): void {
  const types: Record<string, string | undefined> = { "text/html": data.html, "text/plain": data.text ?? "x" };
  const event = Object.assign(new ClipboardEvent("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => types[type] ?? "" } });
  editor.view.dom.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

/** The words of every cell, row by row. */
const cells = () => editor.doc.firstChild!.children.map((row) => row.children.map((cell) => cell.textContent));

function pick(from: string, to: string): void {
  const at = (text: string) => editor.doc.resolve(findText(editor.doc, text)).before(-1);
  editor.view.dispatch(editor.view.state.tr.setSelection(CellSelection.create(editor.doc, at(from), at(to))));
}

describe("cells pasted into a cell", () => {
  it("fill the table from there on, and one undo brings the old ones back", () => {
    editor.open(TABLE).caret("one");
    paste({ html: sheet(["1", "<b>2</b>"], ["3", "4<br>5"]) });
    expect(editor.save()).toBe("| a | b |\n| - | :-: |\n| 1 | **2** |\n| 3 | 4<br>5 |\n");
    editor.type("!");
    expect(cells()[2]![1]).toMatch(/5!$/);
    editor.run(undo);
    editor.run(undo);
    expect(editor.save()).toBe(TABLE);
  });

  it("make the table larger where they need more room", () => {
    editor.open(TABLE).caret("y");
    paste({ html: sheet(["1", "2", "3"], ["4", "5", "6"]) });
    expect(cells()).toEqual([["a", "b", "", ""], ["one", "two", "", ""], ["x", "1", "2", "3"], ["", "4", "5", "6"]]);
    // The new cells stand as their column does, and the file reads back the same.
    const saved = editor.save();
    editor.open(saved);
    expect(cells()[3]).toEqual(["", "4", "5", "6"]);
    expect(editor.doc.firstChild!.lastChild!.child(1).attrs.alignment).toBe("center");
  });

  it("can begin in the header", () => {
    editor.open(TABLE).caret("b");
    paste({ text: "1\t2\n3\t4\n5\t6\n7\t8" });
    expect(cells()).toEqual([["a", "1", "2"], ["one", "3", "4"], ["x", "5", "6"], ["", "7", "8"]]);
  });

  it("leave the rows below a single row alone", () => {
    editor.open(TABLE).caret("one");
    paste({ html: sheet(["1", "2"]) });
    expect(cells()).toEqual([["a", "b"], ["1", "2"], ["x", "y"]]);
  });

  it("come whole from this page too, also over fewer picked cells", () => {
    editor.open(TABLE);
    pick("one", "y");
    const { dom, text } = editor.view.serializeForClipboard(editor.view.state.selection.content());
    pick("two", "two");
    paste({ html: dom.innerHTML, text });
    expect(cells()).toEqual([["a", "b", ""], ["one", "one", "two"], ["x", "x", "y"]]);
  });
});

describe("one value", () => {
  it("goes into the text of the cell, its lines a break apart", () => {
    editor.open(TABLE).caret("one", true);
    paste({ html: sheet(["1<br>2"]) });
    expect(cells()[1]![0]).toMatch(/^one1/);
    editor.open(TABLE).caret("one", true);
    paste({ text: "1\n\n2" });
    expect(editor.save()).toBe(TABLE.replace("one", "one1<br>2"));
  });

  it("keeps the words around it when it is several paragraphs", () => {
    editor.open(TABLE).caret("ne");
    paste({ html: "<p>1</p><p>2</p><p>3</p>" });
    expect(editor.save()).toBe(TABLE.replace("one", "o1<br>2<br>3ne"));
  });

  it("goes into every cell picked", () => {
    editor.open(TABLE);
    pick("two", "y");
    paste({ text: "ok" });
    expect(cells()).toEqual([["a", "b"], ["one", "ok"], ["x", "ok"]]);
  });
});

describe("in an empty line", () => {
  it("cells become a table with the first row as its header", () => {
    editor.open("");
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.atEnd(editor.doc)));
    paste({ html: sheet(["Name", "Price"], ["Tea", "2"]) });
    expect(editor.save()).toMatch(/^\| Name \| Price \|\n\| -+ \| -+ \|\n\| Tea +\| 2 +\|\n$/);
    editor.run(undo);
    expect(editor.doc.textContent).toBe("");
  });
});

describe("cells copied out of a table", () => {
  it("are text with tabs, and come back as the same cells", () => {
    editor.open(TABLE);
    pick("a", "two");
    const { content } = editor.view.state.selection;
    const text = editor.view.someProp("clipboardTextSerializer", (f) => f(content.call(editor.view.state.selection), editor.view));
    expect(text).toBe("a\tb\none\ttwo");
    editor.open("");
    paste({ text: text! });
    expect(cells()).toEqual([["a", "b"], ["one", "two"]]);
  });
});
