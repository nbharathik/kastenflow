// The table as it is drawn: one click leaves a caret and nothing else, cells
// selected together have one outline, and the handles say what they are for.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const PAGE = "| Name | Qty |\n| --- | --- |\n| apple | 3 |\n| pear | 12 |\n\nAfter\n";
const editor = useTestEditor();

const dom = () => editor.view.dom;
const block = () => dom().querySelector<HTMLElement>(".milkdown-table-block")!;
const cells = () => {
  const found: number[] = [];
  editor.doc.descendants((node, pos) => void (/^table_(cell|header)$/.test(node.type.name) && found.push(pos)));
  return found;
};
const select = (a: number, b: number) => editor.view.dispatch(editor.view.state.tr.setSelection(CellSelection.create(editor.doc, cells()[a]!, cells()[b]!)));

/** The pointer over the cell with `text`, as far as jsdom knows of one. */
async function hover(text: string) {
  const cell = [...block().querySelectorAll("td, th")].find((c) => c.textContent === text)!;
  document.elementFromPoint = () => cell;
  cell.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}
const grip = (axis: "row" | "column") => block().querySelector<HTMLButtonElement>(`.kasten-page-table-grip.is-${axis}`)!;

describe("a table in a page", () => {
  it("one click in a cell leaves a caret, no tint, no outline and no +", () => {
    editor.open(PAGE).caret("After");
    const cell = block().querySelector("td")!;
    const at = editor.view.posAtDOM(cell.querySelector("p")!, 0);
    const where = vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos: at, inside: at - 1 });
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) cell.querySelector("p")!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    where.mockRestore();
    expect(editor.view.state.selection).not.toBeInstanceOf(NodeSelection);
    expect(editor.view.state.selection).toBeInstanceOf(TextSelection);
    expect(dom().querySelectorAll(".ProseMirror-selectednode, .selectedCell, .kasten-page-table-picked, [data-show='true']")).toHaveLength(0);
  });

  it("cells selected together have one outline, which goes with the selection", () => {
    editor.open(PAGE);
    select(2, 5);
    expect(dom().querySelectorAll(".kasten-page-table-picked")).toHaveLength(1);
    editor.caret("After");
    expect(dom().querySelectorAll(".kasten-page-table-picked")).toHaveLength(0);
  });

  it("Backspace empties the cells selected", () => {
    editor.open(PAGE);
    select(2, 5);
    editor.press("Backspace");
    expect(editor.save()).toContain("| Name | Qty |");
    expect(editor.doc.firstChild!.child(1).textContent + editor.doc.firstChild!.child(2).textContent).toBe("");
  });

  it("stays the same element while the text in it changes", () => {
    editor.open(PAGE).caret("apple");
    const before = block();
    editor.type("red ");
    expect(block()).toBe(before);
  });

  it("names its two handles, picks the row at a press and opens its menu at a click", async () => {
    editor.open(PAGE).caret("After");
    await hover("pear");
    expect([grip("row").getAttribute("aria-label"), grip("column").getAttribute("aria-label")]).toEqual(["Row 3", "Column Name"]);
    expect(block().querySelectorAll(".kasten-page-table-grip")).toHaveLength(2);
    grip("row").click();
    expect(editor.view.state.selection).toBeInstanceOf(CellSelection);
    const menu = document.querySelector(".kasten-menu")!;
    expect(menu.getAttribute("aria-label")).toBe("Row 3 menu");
    menu.querySelector<HTMLElement>('[data-key="delete"]')!.click();
    expect(editor.save()).toBe(PAGE.replace("| pear | 12 |\n", ""));
    expect(document.querySelector(".kasten-menu")).toBeNull();
  });

  it("sends the handles away while typing", async () => {
    editor.open(PAGE).caret("apple");
    await hover("apple");
    expect(grip("row").dataset.show).toBe("true");
    editor.press("a");
    expect(grip("row").dataset.show).toBe("false");
  });
});
