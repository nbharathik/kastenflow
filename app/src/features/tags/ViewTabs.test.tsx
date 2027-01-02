// The views of a database as tabs, in a row that may be too narrow for them.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TagView } from "../../lib/vault/types";
import { ViewTabs } from "./ViewTabs";

const VIEWS: TagView[] = [
  { name: "All", type: "table" },
  { name: "Pipeline", type: "kanban" },
  { name: "Plan", type: "timeline" },
];
const onSelect = vi.fn();
const open = () => render(<ViewTabs views={VIEWS} active={1} schema={null} onSelect={onSelect} onSave={vi.fn()} />);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  onSelect.mockClear();
});

describe("the tabs of a database", () => {
  it("are all there is while they fit", () => {
    open();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["All", "Pipeline", "Plan"]);
    expect(screen.queryByRole("button", { name: "All views" })).toBeNull();
  });

  it("have a list of all of them beside where they do not fit", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(160);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(320);
    open();
    expect(screen.getByRole("tablist").className).toContain("is-clipped-end");
    fireEvent.click(screen.getByRole("button", { name: "All views" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "Pipeline" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Plan" }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});
