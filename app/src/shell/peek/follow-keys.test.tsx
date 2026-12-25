import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePeek } from "../../features/peek/store";
import { useFollowKeys } from "./follow-keys";

const row = (path: string) => document.querySelector<HTMLElement>(`[data-opens="${path}"]`)!;
const shown = () => usePeek.getState().peek?.path;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div data-peek-closes><div class="kasten-pane"><input>${["a.md", "b.md", "c.md"].map((path) => `<button data-opens="${path}"></button>`).join("")}</div></div>`;
  usePeek.setState({ peek: { path: "a.md", mode: "side" }, row: "a.md", back: [], forward: [] });
  renderHook(() => useFollowKeys());
  row("a.md").focus();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("the arrow keys beside a side peek", () => {
  it("go to the next page, focus and all, in a view that leaves them alone", () => {
    fireEvent.keyDown(row("a.md"), { key: "ArrowDown" });
    expect(shown()).toBe("b.md");
    expect(document.activeElement).toBe(row("b.md"));
    expect(usePeek.getState().back).toEqual([]);
  });

  it("are followed in a view that moves by them itself, once they rest, even if it keeps the key", () => {
    const pane = document.querySelector(".kasten-pane")!;
    pane.addEventListener("keydown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      row(document.activeElement === row("a.md") ? "b.md" : "c.md").focus();
    });
    fireEvent.keyDown(row("a.md"), { key: "ArrowRight" });
    fireEvent.keyDown(row("b.md"), { key: "ArrowRight" });
    expect(shown()).toBe("a.md");
    act(() => void vi.advanceTimersByTime(200));
    expect(shown()).toBe("c.md");
  });

  it("stay the text's own in a field, and any key with Ctrl or Alt", () => {
    fireEvent.keyDown(document.querySelector("input")!, { key: "ArrowDown" });
    fireEvent.keyDown(row("a.md"), { key: "ArrowDown", altKey: true });
    act(() => void vi.advanceTimersByTime(200));
    expect(shown()).toBe("a.md");
  });
});
