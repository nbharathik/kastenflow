// The window "Insert a table": how big, in which look, and with which words. Nothing is on the slide before "Insert".

import type { Element } from "@kasten-slides/wasm";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { mountDialogs } from "../dialogs/test-kit.tsx";

afterEach(cleanup);

type Kit = Awaited<ReturnType<typeof mountDialogs>>;
const open = () => mountDialogs({ make: { kind: "table" } });
const size = (columns: number, rows: number) => screen.getByRole("button", { name: `${columns} ${columns === 1 ? "column" : "columns"} by ${rows} ${rows === 1 ? "row" : "rows"}` });
const cells = () => within(screen.getByRole("region", { name: "Words" })).getAllByRole("textbox") as HTMLInputElement[];
const insert = () => fireEvent.click(screen.getByRole("button", { name: "Insert" }));
const tables = (kit: Kit) => kit.session.slide.elements.filter((e): e is Extract<Element, { type: "table" }> => e.type === "table");
const words = (kit: Kit) => tables(kit)[0]?.rows.map((row) => row.cells.map((cell) => cell.text.paragraphs.map((p) => p.runs.map((r) => r.t).join("")).join("/")));

describe("Insert a table", () => {
  it("starts at three by three, in eight by eight to choose from, and a click on a size changes what is being made", async () => {
    const kit = await open();
    expect(document.activeElement).toBe(size(3, 3));
    expect(document.querySelectorAll(".ks-mk-cell")).toHaveLength(64);
    expect(cells()).toHaveLength(9);
    // Pointing only says the size.
    fireEvent.mouseEnter(size(5, 2));
    expect(screen.getByText("5 × 2")).toBeTruthy();
    expect(document.querySelectorAll(".ks-mk-cell.is-in")).toHaveLength(10);
    expect(cells()).toHaveLength(9);
    fireEvent.click(size(5, 2));
    expect(cells()).toHaveLength(10);
    expect(tables(kit)).toHaveLength(0);
  });

  it("goes on the slide at that size with Insert, as one step of undo, and opens its first cell", async () => {
    const kit = await open();
    fireEvent.click(size(5, 3));
    const steps = kit.session.stepLog.length;
    insert();
    const [made] = tables(kit);
    expect(made?.rows).toHaveLength(3);
    expect(made?.columns).toHaveLength(5);
    expect(made?.headerRow).toBe(true);
    // 5 columns of 160 by 3 rows of 44, in the middle of what the margins of a blank slide leave.
    expect([made?.x, made?.y, made?.w, made?.h]).toEqual([80, 191, 800, 132]);
    expect(kit.ui.state.dialog).toBeNull();
    expect(kit.session.state.editing).toBe(made?.id);
    expect(kit.session.state.cells).toMatchObject({ table: made?.id });
    expect(kit.session.stepLog).toHaveLength(steps + 1);
    expect(kit.errors).toEqual([]);
  });

  it("keeps a big table inside the slide", async () => {
    const kit = await open();
    fireEvent.click(size(8, 8));
    insert();
    const [made] = tables(kit);
    // Eight columns would be 1280 wide: the slide less a margin of 64 each side is 832. Eight rows of 44 fit.
    expect([made?.x, made?.y, made?.w, made?.h]).toEqual([64, 81, 832, 352]);
  });

  it("takes the arrow keys for the size, and Enter for Insert", async () => {
    const kit = await open();
    const grid = screen.getByRole("group", { name: "Table size" });
    for (const key of ["ArrowRight", "ArrowRight", "ArrowDown"]) fireEvent.keyDown(grid, { key });
    expect(document.activeElement).toBe(size(5, 4));
    // Only the place the keys are at can be tabbed to.
    expect(size(5, 4).getAttribute("tabindex")).toBe("0");
    expect(size(1, 1).getAttribute("tabindex")).toBe("-1");
    for (let i = 0; i < 5; i++) fireEvent.keyDown(grid, { key: "ArrowUp" });
    expect(document.activeElement).toBe(size(5, 1));
    fireEvent.keyDown(size(5, 1), { key: "Enter" });
    expect(tables(kit)[0]?.columns).toHaveLength(5);
    expect(tables(kit)[0]?.rows).toHaveLength(1);
  });

  it("takes the words of its cells along, gives a row back with its words, and then leaves the cells closed", async () => {
    const kit = await open();
    fireEvent.change(cells()[0]!, { target: { value: "City" } });
    fireEvent.change(cells()[6]!, { target: { value: "Bonn" } });
    fireEvent.click(size(3, 2));
    expect(cells().map((cell) => cell.value)).not.toContain("Bonn");
    fireEvent.click(size(3, 3));
    expect(cells()[6]!.value).toBe("Bonn");
    insert();
    expect(words(kit)).toEqual([["City", "", ""], ["", "", ""], ["Bonn", "", ""]]);
    expect(kit.session.state.editing).toBeNull();
  });

  it("is filled by cells pasted from a spreadsheet, and grows to hold them", async () => {
    await open();
    fireEvent.paste(cells()[0]!, { clipboardData: { getData: (type: string) => (type === "text/plain" ? "a\tb\tc\td\n1\t2\t3\t4" : "") } });
    await waitFor(() => expect(cells()).toHaveLength(12));
    expect(cells().slice(0, 8).map((cell) => cell.value)).toEqual(["a", "b", "c", "d", "1", "2", "3", "4"]);
  });

  it("goes in with the look that was picked, and with its header row off", async () => {
    const kit = await open();
    const styles = within(screen.getByRole("radiogroup", { name: "Table style" })).getAllByRole("radio") as HTMLInputElement[];
    expect(styles[0]?.checked).toBe(true);
    fireEvent.click(styles[3]!);
    expect(styles[3]?.checked).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Header row" }));
    insert();
    expect(tables(kit)[0]?.tableStyle?.preset).toBeTruthy();
    expect(tables(kit)[0]?.headerRow).toBeFalsy();
  });

  it("can be left with Cancel, putting nothing on the slide", async () => {
    const kit = await open();
    fireEvent.click(size(4, 4));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(kit.ui.state.dialog).toBeNull();
    expect(tables(kit)).toHaveLength(0);
  });
});
