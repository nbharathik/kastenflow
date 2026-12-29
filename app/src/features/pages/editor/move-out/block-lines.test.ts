// The lines that picked blocks stand on in the saved page. The lines are what the core moves, so each case checks
// the very text on them.

import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import { blockUnit } from "../menus/units";
import { pickedBlocks, rangeBetween, type BlocksAt } from "../menus/block-range";
import { blockLines, canMoveOut } from "./block-lines";

const editor = useTestEditor();

/** The blocks from the one holding `first` to the one holding `last`. */
function pick(first: string, last = first): BlocksAt {
  const at = (text: string) => {
    const pos = findText(editor.doc, text);
    if (pos < 0) throw new Error(`no ${text}`);
    return blockUnit(editor.doc, editor.doc.resolve(pos).before())!;
  };
  const [a, b] = [at(first), at(last)];
  if (a.pos === b.pos) return { from: a.pos, to: a.pos + a.node.nodeSize, count: 1 };
  return pickedBlocks(rangeBetween(editor.doc, a.pos, b.pos)!)!;
}

function linesAt(body: string, range: BlocksAt): string {
  const found = blockLines(editor.ctx, editor.doc, range, body);
  if ("error" in found) return found.error;
  return body.split("\n").slice(found.lines.from, found.lines.to + 1).join("\n");
}
const text = (body: string, first: string, last = first) => {
  editor.open(body);
  return linesAt(body, pick(first, last));
};

describe("blocks on the page", () => {
  const body = "Setext\n======\n\n\n\nHard\nwrapped  words\n\n*  odd\n*  list\n\n~~~js\ncode\n\nmore\n~~~\nLast __bold__\n";

  it("finds one block, and several, whatever their spelling and the empty lines between", () => {
    expect(text(body, "Setext")).toBe("Setext\n======");
    expect(text(body, "wrapped")).toBe("Hard\nwrapped  words");
    expect(text(body, "code")).toBe("~~~js\ncode\n\nmore\n~~~");
    expect(text(body, "Setext", "odd")).toBe("Setext\n======\n\n\n\nHard\nwrapped  words\n\n*  odd\n*  list");
    expect(text(body, "Last")).toBe("Last __bold__");
  });

  it("counts lines the same with Windows line ends", () => {
    expect(text(body.replace(/\n/g, "\r\n"), "wrapped", "odd")).toBe("Hard\r\nwrapped  words\r\n\r\n*  odd\r\n*  list\r");
  });

  it("knows which of two blocks that say the same was picked", () => {
    const twice = "Same\n\nBetween\n\nSame\n";
    editor.open(twice);
    const last = editor.doc.childCount - 1;
    const from = editor.doc.content.size - editor.doc.child(last).nodeSize;
    expect(blockLines(editor.ctx, editor.doc, { from, to: editor.doc.content.size, count: 1 }, twice)).toEqual({ lines: { from: 4, to: 4 } });
  });

  it("goes by the page as saved after typing, with empty lines the file does not have", () => {
    editor.open("One\n\nTwo\n\nThree\n");
    editor.caret("One", true).press("Enter").press("Enter").type("New ");
    expect(linesAt(editor.save(), pick("Two"))).toBe("Two");
    expect(linesAt(editor.save(), pick("New", "Three"))).toContain("Three");
  });

  it("refuses when the saved page is not what the editor shows", () => {
    const body = "One\n\nTwo\n";
    editor.open(body);
    expect(linesAt("Zero\n\nOne\n\nTwo\n", pick("Two"))).toMatch(/page changed/);
    expect(linesAt("One\n\nTwo and more\n", pick("One"))).toMatch(/page changed/);
  });
});

describe("items of a list", () => {
  const body = "- a\n- b\n  - b1\n\n    more of b1\n  - b2\n    1) deep\n    2) deeper\n- [ ] c\n\n\n- last\n";

  it("finds an item with all that is under it, at any depth", () => {
    expect(text(body, "a")).toBe("- a");
    expect(text(body, "b1")).toBe("  - b1\n\n    more of b1");
    expect(text(body, "b2")).toBe("  - b2\n    1) deep\n    2) deeper");
    expect(text(body, "deeper")).toBe("    2) deeper");
    expect(text(body, "c", "last")).toBe("- [ ] c\n\n\n- last");
    editor.open(body);
    const b = blockUnit(editor.doc, editor.doc.resolve(findText(editor.doc, "b")).before())!;
    expect(linesAt(body, { from: b.pos, to: b.pos + b.node.nodeSize, count: 1 })).toBe("- b\n  - b1\n\n    more of b1\n  - b2\n    1) deep\n    2) deeper");
  });

  it("refuses an item that shares its line with the one around it", () => {
    expect(text("- - inner\n  - second\n", "inner")).toMatch(/can't be moved/);
    expect(text("- - inner\n  - second\n", "second")).toBe("  - second");
  });
});

describe("blocks inside others", () => {
  const toggle = "Top\n\n<details>\n<summary>More</summary>\n\nInside one\n\n- x\n- y\n\n<details>\n<summary>Inner</summary>\n\nDeep\n\n</details>\n\n</details>\n\nEnd\n";
  const columns = "<!-- columns 30/70 -->\n\nLeft\n\nLeft two\n\n<!-- column -->\n\n- r1\n- r2\n\n<!-- /columns -->\n";

  it("finds them in a toggle, and in a toggle in it", () => {
    expect(text(toggle, "Inside one")).toBe("Inside one");
    expect(text(toggle, "Inside one", "x")).toBe("Inside one\n\n- x\n- y");
    expect(text(toggle, "y")).toBe("- y");
    expect(text(toggle, "Deep")).toBe("Deep");
  });

  it("finds them in each column", () => {
    expect(text(columns, "Left two")).toBe("Left two");
    expect(text(columns, "r2")).toBe("- r2");
  });

  it("offers nothing in a callout or a quote, whose lines are the box's", () => {
    editor.open("> [!tip] T\n> Body\n>\n> - item\n");
    expect(canMoveOut(editor.doc, pick("Body"))).toBe(false);
    expect(canMoveOut(editor.doc, pick("item"))).toBe(false);
    expect(text("> [!tip] T\n> Body\n\nx\n", "x")).toBe("x");
  });

  it("offers nothing for an empty line", () => {
    editor.open("");
    expect(canMoveOut(editor.doc, { from: 0, to: editor.doc.content.size, count: 1 })).toBe(false);
  });
});

describe("what leans on the rest of the page", () => {
  it("reads a footnote and a link by reference with their definitions, which the core copies along", () => {
    const body = "See [this][a].\n\nPlain [x] words\n\n[a]: https://example.org\n\nAfter\n";
    expect(text(body, "See")).toBe("See [this][a].");
    expect(text(body, "Plain")).toBe("Plain [x] words");
    expect(text(body, "Plain", "After")).toBe("Plain [x] words\n\n[a]: https://example.org\n\nAfter");
    expect(text("Note[^1]\n\n[^1]: Why\n", "Note")).toBe("Note[^1]");
  });
});
