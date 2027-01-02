// A page's headings at its right edge: lines that a press opens into a list.
// Beside the text the list stays open, over the text it goes after one choice.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HeadingRail, linesOf } from "./HeadingRail";

const TEXT = "## One\n\nWords.\n\n### Inside one\n\n## Two\n";
const store = (text: string) => ({ get: () => text, set() {}, subscribe: () => () => {} });
const showHeading = vi.fn(() => true);

/** How wide the pane is in the test; the text in it is 700 px wide, in the middle. */
let pane = 1400;
const box = (left: number, width: number) => ({ left, width, right: left + width, top: 0, bottom: 600, height: 600, x: left, y: 0 }) as DOMRect;

function page(text = TEXT) {
  const root = createRef<HTMLDivElement>();
  return render(
    <div className="kasten-page-main">
      <HeadingRail root={root} editor={{ current: { showHeading } }} ready={0} body={store(text)} />
      <div ref={root} className="kasten-page-body" />
      <p>Elsewhere</p>
    </div>,
  );
}

const lines = () => screen.queryByRole("button", { name: "Headings" });
const names = () => within(within(screen.getByRole("navigation", { name: "Headings" })).getByRole("list")).getAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  localStorage.clear();
  showHeading.mockClear();
  pane = 1400;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => pane);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("kasten-page-body") ? box((pane - 700) / 2, 700) : box(0, pane);
  });
});
afterEach(() => {
  // The list's own button closes it for the next test too: whether it stays open is kept for all pages.
  const shut = screen.queryByRole("button", { name: "Close the headings" });
  if (shut) fireEvent.click(shut);
  cleanup();
  vi.restoreAllMocks();
});

describe("the headings at the edge of a page", () => {
  it("are there from two headings on, and nothing opens by itself", () => {
    page("## One\n\nWords.\n");
    expect(screen.queryByRole("navigation")).toBeNull();
    cleanup();
    page();
    expect(lines()!.querySelectorAll("span")).toHaveLength(3);
    fireEvent.mouseOver(lines()!);
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("open as a list that stays beside the text, on the next page too, until it is closed", () => {
    page();
    fireEvent.click(lines()!);
    expect(names()).toEqual(["One", "Inside one", "Two"]);
    expect(document.activeElement?.textContent).toBe("One");
    fireEvent.click(screen.getByRole("button", { name: "Two" }));
    expect(showHeading).toHaveBeenCalledWith("Two", 1, true);
    fireEvent.pointerDown(screen.getByText("Elsewhere"));
    expect(names()).toHaveLength(3);
    cleanup();
    page("## Another\n\n## Page\n");
    expect(names()).toEqual(["Another", "Page"]);
    fireEvent.click(screen.getByRole("button", { name: "Close the headings" }));
    expect(document.activeElement).toBe(lines());
  });

  it("go away again over the text: after a choice, a press beside them, or Esc", () => {
    pane = 760;
    page();
    fireEvent.click(lines()!);
    fireEvent.click(screen.getByRole("button", { name: "Inside one" }));
    expect(showHeading).toHaveBeenCalledWith("Inside one", 1, true);
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(lines()!);
    fireEvent.pointerDown(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(lines()!);
    // It opens at the heading one went to, and the arrows go on from there.
    expect(document.activeElement?.textContent).toBe("Inside one");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Two");
    act(() => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    expect(document.activeElement).toBe(lines());
  });
});

describe("the lines", () => {
  const entries = (count: number) => Array.from({ length: count }, (_, i) => ({ level: 2, text: `Part ${i}`, nth: 1 }));

  it("are one for each heading, and mark the one being read", () => {
    expect(linesOf(entries(3), 1)).toEqual([{ at: 0, here: false }, { at: 1, here: true }, { at: 2, here: false }]);
    // Above the first heading the first is meant.
    expect(linesOf(entries(3), -1)[0]!.here).toBe(true);
  });

  it("stay few on a page with very many headings", () => {
    const lines = linesOf(entries(200), 199);
    expect(lines.length).toBeLessThanOrEqual(40);
    expect(lines.filter((l) => l.here).map((l) => l.at)).toEqual([195]);
  });
});
