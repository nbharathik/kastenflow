// The filter button and its chips from the keyboard: where the focus goes,
// what Escape closes, and a long list found by typing.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";

import { fetchPutOff } from "../lib/later";
import { FilterButton, FilterChips, type FilterDef } from "./FilterChips";

// As once the window has rested a moment.
beforeAll(fetchPutOff);

afterEach(cleanup);

const TAGS = Array.from({ length: 300 }, (_, i) => ({ value: `t${i}`, label: `#tag${i}` }));

function Filters({ start = null, alone = false }: { start?: string | null; alone?: boolean }) {
  const [tag, setTag] = useState<string | null>(start);
  const [archived, setArchived] = useState(false);
  const filters: FilterDef[] = [
    { id: "tag", label: "Tag", value: tag, options: TAGS, onPick: (v) => setTag(TAGS.find((t) => t.value === v)!.label), onClear: () => setTag(null) },
    ...(alone ? [] : [{ id: "archived", label: "Archived", value: archived ? "Only archived" : null, options: [{ value: "yes", label: "Only archived" }], onPick: () => setArchived(true), onClear: () => setArchived(false) }]),
  ];
  return (
    <>
      <FilterButton filters={filters} />
      <FilterChips filters={filters} onClearAll={() => setTag(null)} />
    </>
  );
}

describe("FilterButton and FilterChips", () => {
  it("find a choice in a long list by typing, all from the keyboard", () => {
    render(<Filters />);
    const button = screen.getByRole("button", { name: "Filter" });
    act(() => button.focus());
    fireEvent.keyDown(button, { key: "ArrowDown" });
    const tag = screen.getByRole("menuitem", { name: "Tag" });
    expect(document.activeElement).toBe(tag);
    fireEvent.click(tag);
    const field = screen.getByRole("textbox", { name: "Find in Tag" });
    expect(document.activeElement).toBe(field);
    // Not all are drawn, but all are found.
    expect(screen.getAllByRole("option").length).toBeLessThan(300);
    fireEvent.change(field, { target: { value: "tag299" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Tag: #tag299" })).toBeTruthy();
    expect(document.activeElement).toBe(button);
  });

  it("have the choices of a view's one filter at the first press, and close with Escape", () => {
    render(<Filters alone />);
    const button = screen.getByRole("button", { name: "Filter" });
    act(() => button.focus());
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(screen.queryByRole("menu")).toBeNull();
    const field = screen.getByRole("textbox", { name: "Find in Tag" });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(button);
    fireEvent.change(screen.getByRole("textbox", { name: "Find in Tag" }), { target: { value: "tag299" } });
    fireEvent.click(screen.getByRole("option", { name: /tag299/ }));
    expect(screen.getByRole("button", { name: "Tag: #tag299" })).toBeTruthy();
  });

  it("give the focus back to the button when the last chip goes", async () => {
    render(<Filters start="#tag1" />);
    const chip = screen.getByRole("button", { name: "Tag: #tag1" });
    act(() => chip.focus());
    fireEvent.keyDown(chip, { key: "Delete" });
    expect(screen.queryByRole("group", { name: "Filters that are on" })).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filter" })));
  });
});
