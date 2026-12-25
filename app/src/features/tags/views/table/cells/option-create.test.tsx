// Making options and tags from a cell, the options editor in a column's menu,
// and a new property from the "+" of the header.

import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useWorkspace } from "../../../../workspace/store";
import { fakeBatch } from "../select-testing";
import { NOTES, cellOf, headers, openTable, propsOf, taskYaml } from "../testing";

afterEach(cleanup);

const FLIGHTS = "library/flights.md";
const open = (view?: string) => openTable({ "tags/task.yaml": taskYaml(view), ...NOTES });
const optionsOf = async (vault: Awaited<ReturnType<typeof open>>["vault"], key: string) => (await vault.tagSchemas()).find((s) => s.name === "task")!.properties.find((p) => p.key === key)!.options;

function columnMenu(name: string) {
  const header = screen.getAllByRole("columnheader").find((h) => h.querySelector(".kasten-table-th-label")?.textContent === name)!;
  fireEvent.click(within(header).getByRole("button"));
  return screen.getByRole("menu", { name: `${name} column` });
}

describe("creating an option from a cell", () => {
  it("offers Create for typed text in a select, adds it to the schema, then sets it", async () => {
    const { vault, grid } = await open();
    fireEvent.click(cellOf(grid, "Book flights", "status"));
    const find = screen.getByRole("textbox", { name: "Find an option for status of Book flights" });
    fireEvent.change(find, { target: { value: "Blocked" } });
    const create = within(screen.getByRole("listbox")).getByRole("option", { name: /Create “Blocked”/ });
    await act(async () => fireEvent.click(create));
    await expect.poll(() => optionsOf(vault, "status")).toEqual(["Todo", "Doing", "Done", "Blocked"]);
    await expect.poll(async () => (await propsOf(vault, FLIGHTS)).status).toBe("Blocked");
    expect(cellOf(grid, "Book flights", "status").textContent).toBe("Blocked");
  });

  it("offers no Create for text that is an option already", async () => {
    const { grid } = await open();
    fireEvent.click(cellOf(grid, "Book flights", "status"));
    fireEvent.change(screen.getByRole("textbox", { name: /Find an option/ }), { target: { value: "done" } });
    expect(within(screen.getByRole("listbox")).queryByRole("option", { name: /Create/ })).toBeNull();
  });

  it("adds the option and the value to a multi-select, keeping the menu open", async () => {
    const { vault, grid } = await open();
    fireEvent.click(cellOf(grid, "Book flights", "labels"));
    fireEvent.change(screen.getByRole("textbox", { name: /Find an option/ }), { target: { value: "docs" } });
    await act(async () => fireEvent.keyDown(screen.getByRole("textbox", { name: /Find an option/ }), { key: "Enter" }));
    await expect.poll(() => optionsOf(vault, "labels")).toEqual(["ui", "core", "docs"]);
    await expect.poll(async () => (await propsOf(vault, FLIGHTS)).labels).toEqual(["docs"]);
    expect(screen.getByRole("listbox")).toBeTruthy();
  });
});

describe("the tags column", () => {
  const view = "{name: All, type: table, scope: vault, columns: [status, tags]}";

  it("shows the tags as chips and toggles one with the same change the selection bar makes", async () => {
    const { vault, grid } = await open(view);
    const { runBatch } = fakeBatch(vault);
    const cell = cellOf(grid, "Book flights", "Tags");
    expect(cell.getAttribute("aria-readonly")).toBeNull();
    expect(cell.textContent).toBe("task");
    fireEvent.click(cell);
    const list = screen.getByRole("listbox", { name: "Options" });
    expect(within(list).getByRole("option", { name: "task" }).getAttribute("aria-selected")).toBe("true");
    await act(async () => fireEvent.click(within(list).getByRole("option", { name: "idea" })));
    expect(runBatch.mock.calls[0]![0]).toEqual([{ kind: "tags", path: FLIGHTS, add: ["idea"], remove: [] }]);
  });

  it("creates a new tag by typing it, and takes one off", async () => {
    const { vault, grid } = await open(view);
    const { runBatch } = fakeBatch(vault);
    fireEvent.click(cellOf(grid, "Book flights", "Tags"));
    const find = screen.getByRole("textbox", { name: /Find an option/ });
    fireEvent.change(find, { target: { value: "#fresh" } });
    await act(async () => fireEvent.keyDown(find, { key: "Enter" }));
    expect(runBatch.mock.calls[0]![0]).toEqual([{ kind: "tags", path: FLIGHTS, add: ["fresh"], remove: [] }]);
    await act(async () => fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "task" })));
    expect(runBatch.mock.calls[1]![0]).toEqual([{ kind: "tags", path: FLIGHTS, add: [], remove: ["task"] }]);
  });

  it("leaves a tag the note already has on it when its name is typed with the #", async () => {
    const { vault, grid } = await open(view);
    const { runBatch } = fakeBatch(vault);
    fireEvent.click(cellOf(grid, "Book flights", "Tags"));
    const find = screen.getByRole("textbox", { name: /Find an option/ });
    fireEvent.change(find, { target: { value: "#task" } });
    await act(async () => fireEvent.keyDown(find, { key: "Enter" }));
    expect(runBatch).not.toHaveBeenCalled();
    expect(cellOf(grid, "Book flights", "Tags").textContent).toContain("task");
  });

  it("opens from the keyboard with Enter", async () => {
    const { grid } = await open(view);
    fireEvent.click(cellOf(grid, "Book flights", "Title"));
    grid.focus();
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(screen.getByRole("textbox", { name: "Find an option for Tags of Book flights" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("textbox", { name: /Find an option/ }), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("the options of a column", () => {
  const editor = () => screen.getByRole("dialog", { name: "Options of status" });

  it("renames an option in the notes that have it, reorders, and removes one leaving notes alone", async () => {
    const { vault, grid } = await open();
    fireEvent.click(within(columnMenu("status")).getByRole("menuitem", { name: "Options" }));
    expect(editor().textContent).toContain("A new name follows into every note that has the option");
    const name = within(editor()).getByRole("textbox", { name: "Name of option Doing" });
    fireEvent.change(name, { target: { value: "Active" } });
    await act(async () => fireEvent.blur(name));
    await expect.poll(() => optionsOf(vault, "status")).toEqual(["Todo", "Active", "Done"]);
    await expect.poll(async () => (await propsOf(vault, "library/intro.md")).status).toBe("Active");

    await act(async () => fireEvent.click(within(editor()).getByRole("button", { name: "Move Done up" })));
    await expect.poll(() => optionsOf(vault, "status")).toEqual(["Todo", "Done", "Active"]);

    await act(async () => fireEvent.click(within(editor()).getByRole("button", { name: "Remove Todo" })));
    await expect.poll(() => optionsOf(vault, "status")).toEqual(["Done", "Active"]);
    // A note that still has the removed value keeps it.
    expect((await propsOf(vault, FLIGHTS)).status).toBe("Todo");
    expect(cellOf(grid, "Book flights", "status").textContent).toBe("Todo");
  });

  it("says which value is no longer an option when a multi-select holding it is picked in, instead of failing silently", async () => {
    const flights = "---\nid: n-flights\ntitle: Book flights\ntags: [task]\nprops:\n  labels: [legacy]\n---\nB\n";
    const { vault, grid } = await openTable({ "tags/task.yaml": taskYaml(), ...NOTES, [FLIGHTS]: flights });
    fireEvent.click(cellOf(grid, "Book flights", "labels"));
    await act(async () => fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "core" })));
    expect((await propsOf(vault, FLIGHTS)).labels).toEqual(["legacy"]);
    expect(useWorkspace.getState().toasts.map((t) => t.text).join(" ")).toContain("legacy");
    // Taking the stale value off first works, and then the pick does.
    await act(async () => fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "legacy" })));
    await expect.poll(async () => (await propsOf(vault, FLIGHTS)).labels).toBeUndefined();
  });

  it("has no Options item for other types", async () => {
    await open();
    expect(within(columnMenu("points")).queryByRole("menuitem", { name: "Options" })).toBeNull();
  });
});

describe("a new property from the header", () => {
  it("adds a property of a name and type to the schema and shows it", async () => {
    const { vault, grid } = await open("{name: All, type: table, columns: [status]}");
    fireEvent.click(screen.getByRole("button", { name: "Show a property" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Show a property" })).getByRole("menuitem", { name: "New property…" }));
    const form = screen.getByRole("dialog", { name: "New property" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Property name" }), { target: { value: "owner" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Property type" }), { target: { value: "select" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add property" })));
    await expect.poll(async () => (await vault.tagSchemas()).find((s) => s.name === "task")!.properties.map((p) => `${p.key}:${p.type}`)).toContain("owner:select");
    await expect.poll(() => headers(grid)).toEqual(["Title", "status", "owner"]);
  });

  it("refuses a name the tag already has", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Show a property" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Show a property" })).getByRole("menuitem", { name: "New property…" }));
    const form = screen.getByRole("dialog", { name: "New property" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Property name" }), { target: { value: "Status" } });
    expect(within(form).getByRole("button", { name: "Add property" }).hasAttribute("disabled")).toBe(true);
    expect(form.textContent).toContain("exists");
  });
});
