// The row under the tabs: it goes back, names the path and folds what does not fit.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PaneBar } from "./PaneBar";

const step = (can: boolean, onPress = vi.fn()) => ({ can, onPress });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("goes back, opens a parent, and names where you are", () => {
  const back = vi.fn();
  const up = vi.fn();
  render(<PaneBar back={step(true, back)} forward={step(false)} crumbs={[{ id: "a", label: "Home", onOpen: up }, { id: "b", label: "Notes" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  expect(back).toHaveBeenCalledOnce();
  expect(up).toHaveBeenCalledOnce();
  expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  expect(document.querySelector("[aria-current=page]")?.textContent).toBe("Notes");
});

it("puts the actions that do not fit into More, where they still work", () => {
  // Each part is 100 wide, in a bar of 330.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 100 } as DOMRect);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(330);
  const find = vi.fn();
  const off = vi.fn();
  render(
    <PaneBar
      back={step(false)}
      forward={step(false)}
      crumbs={[{ id: "b", label: "Notes" }]}
      actions={[
        { id: "new", label: "New", icon: "plus", onSelect: vi.fn() },
        { id: "filter", label: "Filter", icon: "filter", onSelect: vi.fn() },
        { id: "find", label: "Find", icon: "search", onSelect: find },
        { id: "empty", label: "Empty the trash", icon: "trash", disabled: true, onSelect: off },
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: "New" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Find" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  // One that is off is off there too, and the arrows pass it by.
  const empty = screen.getByRole("menuitem", { name: "Empty the trash" });
  expect(empty.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(empty);
  expect(off).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("menuitem", { name: "Find" }));
  expect(find).toHaveBeenCalledOnce();
});

it("shows every button there is room for, in the order given, and says none of them twice", () => {
  const panel = { open: false, onToggle: vi.fn() };
  const star = { id: "star", label: "Star", icon: "star", onSelect: vi.fn() } as const;
  render(<PaneBar crumbs={[{ id: "b", label: "Notes" }]} actions={[star, { ...star, id: "ai", label: "AI panel" }]} panel={panel} more={[{ label: "Export", onSelect: vi.fn() }]} />);
  expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Star", "AI panel", "Outline and details", "More"]);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(screen.getAllByRole("menuitem").map((row) => row.textContent)).toEqual(["Export"]);
});

it("takes the name in fewer letters in a narrow pane, and leaves out what the tab says too", () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 100 } as DOMRect);
  const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
  const crumbs = [
    { id: "view", label: "Calendar", named: true, onOpen: vi.fn() },
    { id: "period", label: "December 2026", short: "Dec 2026" },
  ];
  const { unmount } = render(<PaneBar crumbs={crumbs} />);
  expect(document.querySelector("nav")?.textContent).toBe("CalendarDecember 2026");
  unmount();
  width.mockReturnValue(150);
  render(<PaneBar crumbs={crumbs} />);
  expect(document.querySelector("nav")?.textContent).toBe("Dec 2026");
  // The whole of it is a rest of the mouse away.
  expect(document.querySelector("[aria-current=page]")?.getAttribute("title")).toBe("December 2026");
  expect(screen.queryByRole("button", { name: "Show the parents left out" })).toBeNull();
});
