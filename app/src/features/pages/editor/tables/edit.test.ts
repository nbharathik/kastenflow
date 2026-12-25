// Rows and columns moved, copied and taken out: the file says it with the
// bytes of the rows left alone, and one undo gives the same bytes back.

import { undo } from "@milkdown/kit/prose/history";
import type { Transaction } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { MenuItem } from "../ui/popover";
import { moveLine } from "./move-keys";
import { append, duplicate, moved, moveTo, pick, remove } from "./edit";
import { lineSections } from "./handle-menu";
import { tableKey } from "./keys";
import { tableAround } from "./ops";

const HEAD = "| Name  | Qty | Note |\n|:------|----:|------|";
const APPLE = "| apple |   3 | red  |";
const PEAR = "| pear  |  12 | green |";
const PLUM = "| plum | 7 | |";
const page = (...lines: string[]) => ["Before.", "", ...lines, "", "After.", ""].join("\n");
const PAGE = page(HEAD, APPLE, PEAR, PLUM);

const editor = useTestEditor();

const tablePos = () => {
  let at = -1;
  editor.doc.forEach((node, offset) => void (node.type.name === "table" && (at = offset)));
  return at;
};
const rows = () => {
  const said: string[][] = [];
  editor.doc.nodeAt(tablePos())?.forEach((row) => {
    said.push(Array.from({ length: row.childCount }, (_, i) => row.child(i).textContent));
  });
  return said;
};
const kinds = () => Array.from({ length: editor.doc.nodeAt(tablePos())!.childCount }, (_, i) => editor.doc.nodeAt(tablePos())!.child(i).type.name);

/** Does one edit, gives what is saved, and checks that one undo takes it back to the byte. */
function edited(make: (pos: number) => Transaction | null, text = PAGE): string {
  editor.open(text);
  const tr = make(tablePos());
  if (tr) editor.view.dispatch(tr);
  editor.doc.check();
  const saved = editor.save();
  const now = editor.doc;
  editor.run(undo);
  expect(editor.save()).toBe(text);
  editor.view.dispatch(editor.view.state.tr.replaceWith(0, editor.doc.content.size, now.content));
  return saved;
}

const state = () => editor.view.state;

describe("moved", () => {
  it("puts a span at any gap, and leaves it where it is at its own", () => {
    expect(moved(["a", "b", "c", "d"], { from: 1, to: 2 }, 4)).toEqual(["a", "c", "d", "b"]);
    expect(moved(["a", "b", "c", "d"], { from: 2, to: 4 }, 1)).toEqual(["a", "c", "d", "b"]);
    expect(moved(["a", "b", "c"], { from: 1, to: 2 }, 2)).toEqual(["a", "b", "c"]);
  });
});

describe("rows", () => {
  it("move with their bytes", () => {
    expect(edited((pos) => moveTo(state(), pos, "row", { from: 1, to: 2 }, 4))).toBe(page(HEAD, PEAR, PLUM, APPLE));
  });

  it("moved to the top become the header, and the header an ordinary row", () => {
    edited((pos) => moveTo(state(), pos, "row", { from: 2, to: 3 }, 0));
    expect(rows().map((row) => row[0])).toEqual(["pear", "Name", "apple", "plum"]);
    expect(kinds()).toEqual(["table_header_row", "table_row", "table_row", "table_row"]);
  });

  it("are copied under themselves", () => {
    expect(edited((pos) => duplicate(state(), pos, "row", { from: 1, to: 2 }))).toBe(page(HEAD, APPLE, "| apple | 3 | red |", PEAR, PLUM));
  });

  it("are taken out, and nothing else", () => {
    expect(edited((pos) => remove(state(), pos, "row", { from: 2, to: 3 }))).toBe(page(HEAD, APPLE, PLUM));
  });

  it("the last one under the header leaves an empty one, for a table needs it", () => {
    edited((pos) => remove(state(), pos, "row", { from: 1, to: 4 }));
    expect(rows()).toEqual([
      ["Name", "Qty", "Note"],
      ["", "", ""],
    ]);
  });

  it("without the header the next one is the header", () => {
    edited((pos) => remove(state(), pos, "row", { from: 0, to: 1 }));
    expect(rows()[0]).toEqual(["apple", "3", "red"]);
    expect(kinds()[0]).toBe("table_header_row");
  });

  it("all of them take the table with them", () => {
    expect(edited((pos) => remove(state(), pos, "row", { from: 0, to: 4 }))).toBe("Before.\n\nAfter.\n");
  });

  it("are added at the end as one line", () => {
    expect(edited((pos) => append(state(), pos, "row"))).toBe(page(HEAD, APPLE, PEAR, PLUM, "|  |  |  |"));
  });
});

describe("columns", () => {
  it("move with their alignment", () => {
    const saved = edited((pos) => moveTo(state(), pos, "column", { from: 1, to: 2 }, 0));
    expect(rows()[1]).toEqual(["3", "apple", "red"]);
    expect(saved.split("\n")[3]).toMatch(/^\|\s*-+:\s*\|\s*:-+\s*\|\s*-+\s*\|$/);
  });

  it("are copied and taken out", () => {
    edited((pos) => duplicate(state(), pos, "column", { from: 0, to: 1 }));
    expect(rows()[2]).toEqual(["pear", "pear", "12", "green"]);
    edited((pos) => remove(state(), pos, "column", { from: 0, to: 1 }));
    expect(rows()[2]).toEqual(["12", "green"]);
  });

  it("the last one takes the table with it", () => {
    expect(edited((pos) => remove(state(), pos, "column", { from: 0, to: 3 }))).toBe("Before.\n\nAfter.\n");
  });
});

describe("the menu of a row and a column", () => {
  const items = (axis: "row" | "column"): MenuItem[] => lineSections(editor.view, axis).flatMap((s) => s.items);
  const choose = (axis: "row" | "column", key: string) => items(axis).find((i) => i.key === key)!.onPick!();

  it("offers for the header only what a file can hold", () => {
    editor.open(PAGE).caret("Name");
    expect(items("row").map((i) => i.key)).toEqual(["insert-below", "duplicate", "clear", "delete"]);
    editor.caret("apple");
    expect(items("row").map((i) => i.key)).toEqual(["insert-above", "insert-below", "duplicate", "move-on", "use-as-header", "clear", "delete"]);
    expect(items("column").map((i) => i.key)).toEqual(["insert-left", "insert-right", "duplicate", "move-on", "align", "clear", "delete"]);
  });

  it("moves the caret's row and leaves it selected, to move it again", () => {
    editor.open(PAGE).caret("pear");
    choose("row", "move-back");
    expect(rows().map((row) => row[0])).toEqual(["Name", "pear", "apple", "plum"]);
    expect(state().selection).toBeInstanceOf(CellSelection);
    expect(tableAround(state())).toMatchObject({ row: 1 });
    choose("row", "move-on");
    expect(editor.save()).toBe(PAGE);
  });

  it("empties a whole row or column with one undo", () => {
    editor.open(PAGE).caret("pear");
    choose("row", "clear");
    expect(rows()[2]).toEqual(["", "", ""]);
    editor.run(undo);
    expect(editor.save()).toBe(PAGE);
  });

  it("deletes the row of the caret and stays in its column", () => {
    editor.open(PAGE).caret("green");
    choose("row", "delete");
    expect(editor.save()).toBe(page(HEAD, APPLE, PLUM));
    expect(tableAround(state())).toMatchObject({ row: 2, col: 2 });
  });
});

describe("Alt+Shift and an arrow", () => {
  const at = () => editor.view.state.selection.$from;
  it("move the caret's row and column, the caret staying at its letter, and one undo each takes them back", () => {
    editor.open(PAGE).caret("ap", true).press("ArrowDown", { altKey: true, shiftKey: true });
    expect(rows().map((row) => row[0])).toEqual(["Name", "pear", "apple", "plum"]);
    expect([at().parent.textContent, at().parentOffset]).toEqual(["apple", 2]);
    editor.press("ArrowRight", { altKey: true, shiftKey: true });
    expect(rows()[2]).toEqual(["3", "apple", "red"]);
    expect([at().parent.textContent, at().parentOffset]).toEqual(["apple", 2]);
    editor.run(undo);
    editor.run(undo);
    expect(editor.save()).toBe(PAGE);
  });

  it("leave the header where it is, and stop at the table's edges", () => {
    editor.open(PAGE).caret("Name").run(moveLine("row", 1));
    editor.caret("apple").run(moveLine("row", -1));
    editor.caret("plum").run(moveLine("row", 1));
    editor.run(moveLine("column", -1));
    expect(editor.save()).toBe(PAGE);
  });
});

describe("keys with cells picked", () => {
  const press = (span: { from: number; to: number }, key: string, shift = false) => {
    editor.open(PAGE);
    editor.view.dispatch(pick(state().tr, tablePos(), "row", span));
    const used = tableKey(state(), (tr) => editor.view.dispatch(tr), key, shift);
    const at = tableAround(state());
    return { used, at: at && [at.row, at.col], caret: state().selection.empty, rows: rows().length };
  };

  it("Enter goes into the first of them, Tab on from the last, and neither changes a word", () => {
    expect(press({ from: 1, to: 3 }, "Enter")).toEqual({ used: true, at: [1, 0], caret: true, rows: 4 });
    expect(press({ from: 1, to: 3 }, "Tab")).toEqual({ used: true, at: [3, 0], caret: true, rows: 4 });
    expect(press({ from: 1, to: 3 }, "Tab", true)).toEqual({ used: true, at: [0, 2], caret: true, rows: 4 });
    expect(press({ from: 3, to: 4 }, "Tab")).toEqual({ used: true, at: [4, 0], caret: true, rows: 5 });
  });
});
