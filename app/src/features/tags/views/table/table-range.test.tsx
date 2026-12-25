// Ranges of cells (picking, copying, clearing, filling down, one value pasted
// into all), columns moved by their headers, new rows from the keyboard, and
// a new row in a group.

import { act, cleanup, createEvent, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../../../peek/store";
import { useWorkspace } from "../../../workspace/store";
import { fakeBatch, paste, press, toastAction, toasts } from "./select-testing";
import { NOTES, cellOf, headers, openTable, savedView, taskYaml, titles } from "./testing";

afterEach(() => {
  cleanup();
  usePeek.getState().close();
});

// Rows by title: Book flights (Todo, 5), Plan budget (Done), Write intro (Doing, 3).
const open = async (view = "{name: R, type: table, columns: [status, points, urgent]}") => {
  const opened = await openTable({ "tags/task.yaml": taskYaml(view), ...NOTES });
  return { ...opened, ...fakeBatch(opened.vault) };
};
const pick = (grid: HTMLElement, title: string, column: string) => fireEvent.click(cellOf(grid, title, column), { ctrlKey: true });
const ranged = (grid: HTMLElement) => grid.querySelectorAll(".kasten-table-cell[aria-selected='true']").length;

/** What Ctrl+C puts on the clipboard. */
function copied(grid: HTMLElement): Record<string, string> {
  const data: Record<string, string> = {};
  const event = createEvent.copy(grid, { clipboardData: { setData: (type: string, text: string) => void (data[type] = text) } });
  fireEvent(grid, event);
  return data;
}

describe("a range of cells", () => {
  it("grows with Shift+arrows and Shift+click, and is copied as text and as a table", async () => {
    const { grid } = await open();
    pick(grid, "Book flights", "status");
    press(grid, "ArrowRight", { shiftKey: true });
    press(grid, "ArrowDown", { shiftKey: true });
    expect(ranged(grid)).toBe(4);
    expect(copied(grid)["text/plain"]).toBe("Todo\t5\nDone\t");
    fireEvent.click(cellOf(grid, "Write intro", "points"), { shiftKey: true });
    const data = copied(grid);
    expect(data["text/plain"]).toBe("Todo\t5\nDone\t\nDoing\t3");
    expect(data["text/html"]).toContain("<tr><td>Todo</td><td>5</td></tr>");
    // Escape: the range, the cell's row, and then nothing.
    press(grid, "Escape");
    expect(ranged(grid)).toBe(1);
    press(grid, "Escape");
    expect(cellOf(grid, "Book flights", "Title").getAttribute("aria-selected")).toBe("true");
    press(grid, "Escape");
    expect(ranged(grid)).toBe(0);
  });

  it("is picked by dragging, which never edits", async () => {
    const { grid } = await open();
    const from = cellOf(grid, "Book flights", "points");
    const to = cellOf(grid, "Write intro", "points");
    fireEvent.pointerDown(from, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(to, { clientX: 10, clientY: 80 });
    fireEvent.pointerUp(to, { clientX: 10, clientY: 80 });
    fireEvent.click(to);
    expect(ranged(grid)).toBe(3);
    expect(within(grid).queryByRole("textbox")).toBeNull();
  });

  it("is cleared by Delete as one change with one Undo", async () => {
    const { grid, runBatch, undoCommit } = await open();
    pick(grid, "Book flights", "status");
    press(grid, "ArrowRight", { shiftKey: true });
    press(grid, "ArrowDown", { shiftKey: true });
    await act(async () => void press(grid, "Delete"));
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    expect(runBatch.mock.calls[0]![0]).toEqual([
      { kind: "update_props", path: "library/flights.md", props: { status: null, points: null } },
      { kind: "update_props", path: "library/budget.md", props: { status: null } },
    ]);
    await waitFor(() => expect(toasts().at(-1)).toContain("Cleared cells in"));
    await act(async () => toastAction()!.run());
    expect(undoCommit).toHaveBeenCalledTimes(1);
  });

  it("fills down with Ctrl+D and with the corner, one change with one Undo each", async () => {
    const { grid, runBatch, undoCommit } = await open();
    pick(grid, "Book flights", "status");
    press(grid, "ArrowDown", { shiftKey: true });
    press(grid, "ArrowDown", { shiftKey: true });
    await act(async () => void press(grid, "d", { ctrlKey: true }));
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    expect(runBatch.mock.calls[0]![0]).toEqual([
      { kind: "update_props", path: "library/budget.md", props: { status: "Todo" } },
      { kind: "update_props", path: "library/intro.md", props: { status: "Todo" } },
    ]);
    await waitFor(() => expect(toasts().at(-1)).toContain("Filled"));
    await act(async () => toastAction()!.run());
    expect(undoCommit).toHaveBeenCalledTimes(1);

    pick(grid, "Book flights", "points");
    fireEvent.pointerDown(cellOf(grid, "Book flights", "points").querySelector(".kasten-table-corner")!, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(cellOf(grid, "Plan budget", "points"), { clientX: 10, clientY: 50 });
    await act(async () => void fireEvent.pointerUp(window, { clientX: 10, clientY: 50 }));
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(2));
    expect(runBatch.mock.calls[1]![0]).toEqual([{ kind: "update_props", path: "library/budget.md", props: { points: 5 } }]);
  });

  it("changes nothing when the vault refuses a fill, and says why", async () => {
    const { grid, runBatch, vault } = await open();
    runBatch.mockRejectedValueOnce(new Error("Change 1 of 2 (update_props): the page is read-only. Nothing in the batch was changed."));
    pick(grid, "Plan budget", "status");
    await act(async () => void press(grid, "d", { ctrlKey: true }));
    await waitFor(() => expect(toasts().at(-1)).toMatch(/read-only/));
    expect((await vault.read("library/budget.md")).meta.props.status).toBe("Done");
  });

  it("takes one pasted value into all its cells", async () => {
    const { grid, runBatch } = await open();
    pick(grid, "Book flights", "points");
    press(grid, "ArrowDown", { shiftKey: true });
    await act(async () => void paste(grid, "8"));
    await waitFor(() => expect(runBatch).toHaveBeenCalledTimes(1));
    expect(runBatch.mock.calls[0]![0].map((c) => c.props)).toEqual([{ points: 8 }, { points: 8 }]);
  });
});

describe("a row's keys", () => {
  it("Space opens it beside, and what is beside follows the arrows", async () => {
    const { grid } = await open();
    grid.focus();
    press(grid, "ArrowDown");
    await act(async () => void press(grid, " "));
    expect(usePeek.getState().peek?.path).toBe("library/flights.md");
    await act(async () => void press(grid, "ArrowDown"));
    await waitFor(() => expect(usePeek.getState().peek?.path).toBe("library/budget.md"));
  });
});

describe("new rows from the keyboard", () => {
  it("opens the last row with ArrowDown, makes one page after another, and goes back with Escape", async () => {
    const { grid } = await open();
    grid.focus();
    for (let i = 0; i < 4; i++) press(grid, "ArrowDown");
    const field = screen.getByRole("textbox", { name: "Title of a new row in #task" }) as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    for (const title of ["Xylophone", "Yoga"]) {
      fireEvent.change(field, { target: { value: title } });
      await act(async () => fireEvent.submit(field.closest("form")!));
      await waitFor(() => expect(titles(grid)).toContain(title));
      expect(field.value).toBe("");
    }
    fireEvent.keyDown(field, { key: "Escape" });
    expect(document.activeElement).toBe(grid);
    expect(cellOf(grid, "Yoga", "Title").getAttribute("aria-selected")).toBe("true");
    press(grid, "c");
    expect(screen.getByRole("textbox", { name: "Title of a new row in #task" })).toBeTruthy();
  });

  it("gives a page made in a group that group's value", async () => {
    const { grid } = await open("{name: G, type: table, group_by: status, columns: [status]}");
    fireEvent.click(screen.getByRole("button", { name: "New in Doing" }));
    const field = screen.getByRole("textbox", { name: "Title of a new row in #task" });
    fireEvent.change(field, { target: { value: "Paint" } });
    await act(async () => fireEvent.submit(field.closest("form")!));
    await waitFor(() => expect(titles(grid)).toContain("Paint"));
    expect(useWorkspace.getState().notes.find((n) => n.title === "Paint")!.props.status).toBe("Doing");
  });
});

describe("columns by their headers", () => {
  const button = (name: string) => screen.getByTitle(new RegExp(`^${name} · `));

  it("move with Alt and the arrows, and by dragging; Escape puts a drag back", async () => {
    const { vault, grid } = await open("{name: M, type: table, columns: [status, points, urgent], widths: {title: 300, status: 100, points: 100, urgent: 100}}");
    await act(async () => void fireEvent.keyDown(button("status"), { key: "ArrowRight", altKey: true }));
    await expect.poll(async () => (await savedView(vault)).columns).toEqual(["points", "status", "urgent"]);
    const save = vi.spyOn(vault, "setTagViews");
    fireEvent.pointerDown(button("urgent"), { button: 0, clientX: 550 });
    fireEvent.pointerMove(window, { clientX: 310 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(window, { clientX: 310 });
    expect(save).not.toHaveBeenCalled();
    fireEvent.pointerDown(button("urgent"), { button: 0, clientX: 550 });
    fireEvent.pointerMove(window, { clientX: 310 });
    await act(async () => void fireEvent.pointerUp(window, { clientX: 310 }));
    await expect.poll(async () => (await savedView(vault)).columns).toEqual(["urgent", "points", "status"]);
    await waitFor(() => expect(headers(grid)).toEqual(["Title", "urgent", "points", "status"]));
  });
});
