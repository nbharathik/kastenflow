import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TagSchema, TagView } from "../../lib/vault/types";
import { ViewBar } from "./ViewBar";

afterEach(cleanup);

const schema: TagSchema = {
  name: "task",
  color: null,
  path: "tags/task.yaml",
  views: [],
  properties: [
    { key: "status", type: "select", options: ["todo", "done"] },
    { key: "stage", type: "select", options: ["a", "b"] },
    { key: "due", type: "date", options: [] },
    { key: "when", type: "date", options: [] },
  ],
};

function bar(view: TagView, onChange = vi.fn()) {
  render(<ViewBar view={view} schema={schema} shown={3} total={3} onChange={onChange} />);
  return onChange;
}

/** Opens More, and one of its submenus. */
function more(submenu?: string) {
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  if (submenu) fireEvent.click(screen.getByRole("menuitem", { name: submenu }));
}
const pick = (name: string) => fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));

describe("the bar over a view", () => {
  it("has its buttons in one toolbar, and nothing under them while nothing is on", () => {
    const { container } = render(<ViewBar view={{ name: "v", type: "kanban" }} schema={schema} shown={1} total={1} onChange={() => {}} onNew={() => {}} />);
    const tools = within(screen.getByRole("toolbar", { name: "View settings" })).getAllByRole("button");
    expect(tools.map((t) => t.getAttribute("aria-label"))).toEqual(["Filter", "Properties", "More", "New page"]);
    expect(container.querySelector("select")).toBeNull();
    expect(container.querySelector(".kasten-bar-chips")).toBeNull();
  });

  it("is one Tab stop, with the arrow keys between its buttons", () => {
    bar({ name: "v", type: "table" });
    const names = () => screen.getAllByRole("button").filter((b) => b.tabIndex === 0).map((b) => b.getAttribute("aria-label"));
    expect(names()).toEqual(["Filter"]);
    screen.getByRole("button", { name: "Filter" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Properties");
    expect(names()).toEqual(["Properties"]);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("More");
  });

  it("board: groups by another property", () => {
    const onChange = bar({ name: "v", type: "kanban" });
    more("Group by");
    expect(screen.getByRole("menuitemcheckbox", { name: "status" }).getAttribute("aria-checked")).toBe("true");
    pick("stage");
    expect(onChange).toHaveBeenCalledWith({ name: "v", type: "kanban", group_by: "stage" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("calendar: takes its days from another date", () => {
    const onChange = bar({ name: "v", type: "calendar" });
    more("Dates from");
    pick("when");
    expect(onChange).toHaveBeenCalledWith({ name: "v", type: "calendar", date: "when" });
  });

  it("gallery: sets the size of its cards, and leaves the usual one out", () => {
    const onChange = bar({ name: "v", type: "gallery", card_size: "large" });
    more("Card size");
    pick("Small");
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "gallery", card_size: "small" });
    more("Card preview");
    pick("First lines");
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "gallery", card_size: "large", card_preview: "text" });
  });

  it("timeline: writes its start with every change, and no end that is the start", () => {
    const onChange = bar({ name: "v", type: "timeline", start: "due", end: "when" });
    more("Starts at");
    pick("when");
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "timeline", start: "when" });
  });

  it("adds a sort, and Escape adds none", () => {
    const onChange = bar({ name: "v", type: "table" });
    more("Sort by");
    fireEvent.keyDown(screen.getByRole("menuitemcheckbox", { name: "due" }), { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
    pickSort("due");
    expect(onChange).toHaveBeenCalledWith({ name: "v", type: "table", sort: [{ key: "due", dir: "asc" }] });
  });

  it("changes a filter in place, as it is chosen", () => {
    const onChange = bar({ name: "v", type: "table", filter: [{ key: "status", op: "is", value: "todo" }] });
    fireEvent.click(screen.getByRole("button", { name: "status is todo" }));
    const panel = screen.getByRole("dialog", { name: "Change the filter" });
    fireEvent.click(within(panel).getByRole("button", { name: /^Value:/ }));
    fireEvent.click(within(screen.getByRole("listbox", { name: "Value" })).getByRole("option", { name: "done" }));
    expect(onChange).toHaveBeenCalledWith({ name: "v", type: "table", filter: [{ key: "status", op: "is", value: "done" }] });
  });

  it("clears filters, sorts and groups at once", () => {
    const onChange = bar({ name: "v", type: "table", group_by: "status", filter: [{ key: "status", op: "is", value: "todo" }], sort: [{ key: "due", dir: "asc" }] });
    expect(screen.getByRole("button", { name: /^Grouped by status/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith({ name: "v", type: "table" }, "Cleared what was set in “v”");
  });
});

function pickSort(name: string) {
  if (!screen.queryByRole("menuitemcheckbox", { name })) {
    const sort = screen.queryByRole("menuitem", { name: "Sort by" });
    if (sort) fireEvent.click(sort);
    else more("Sort by");
  }
  pick(name);
}

describe("Properties", () => {
  const open = (view: TagView) => {
    const onChange = bar(view);
    fireEvent.click(screen.getByRole("button", { name: "Properties" }));
    return onChange;
  };

  it("shows, hides and orders what the view shows, all of it in the view", () => {
    const onChange = open({ name: "v", type: "list", columns: ["due", "status"] });
    const names = () => screen.getAllByRole("switch").map((s) => `${s.getAttribute("aria-label")} ${s.getAttribute("aria-checked")}`);
    expect(names().slice(0, 2)).toEqual(["due true", "status true"]);
    fireEvent.click(screen.getByRole("switch", { name: "due" }));
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "list", columns: ["status"] });
    fireEvent.click(screen.getByRole("switch", { name: "stage" }));
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "list", columns: ["due", "status", "stage"] });
    fireEvent.keyDown(screen.getByRole("switch", { name: "due" }), { key: "ArrowDown", altKey: true });
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "list", columns: ["status", "due"] });
    fireEvent.click(screen.getByRole("button", { name: "Hide all" }));
    expect(onChange).toHaveBeenLastCalledWith({ name: "v", type: "list", columns: [] });
  });

  it("makes a new property and shows it in the view", async () => {
    const onChange = vi.fn();
    const save = vi.fn(async () => true);
    render(<ViewBar view={{ name: "v", type: "list", columns: [] }} schema={schema} shown={3} total={3} onChange={onChange} onSaveProperties={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Properties" }));
    fireEvent.click(screen.getByRole("button", { name: "New property" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Property name" }), { target: { value: "due" } });
    expect(screen.getByText("There is a property of that name already")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Property name" }), { target: { value: "points" } });
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith({ name: "v", type: "list", columns: ["points"] }));
    expect(save).toHaveBeenCalledWith([...schema.properties, expect.objectContaining({ key: "points", type: "text" })]);
  });
});
