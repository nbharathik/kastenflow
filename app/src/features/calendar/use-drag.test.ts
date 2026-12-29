// A drag that is still going when the calendar goes away (the tab closes, the view changes) leaves nothing behind: no listener on the
// window, no timer that would draw a view that is gone.

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DATE_DRAG, type Dragged } from "./actions";
import { useDrag } from "./use-drag";

const callbacks = { find: () => undefined, drop: vi.fn(), event: vi.fn(), turn: vi.fn() };
const what = { kind: "item", item: { day: "2026-11-02", path: "a.md", title: "A" } } as unknown as Dragged;
const start = () => ({ dataTransfer: { effectAllowed: "", setData: vi.fn() }, currentTarget: document.createElement("div") }) as never;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("dragging in the calendar", () => {
  it("takes its window listener off when the view goes away mid-drag", () => {
    const added = vi.spyOn(window, "addEventListener");
    const removed = vi.spyOn(window, "removeEventListener");
    const { result, unmount } = renderHook(() => useDrag(callbacks));
    result.current.actions.dragStart(what, start());
    vi.advanceTimersByTime(1);
    expect(added.mock.calls.some(([type]) => type === "mousemove")).toBe(true);
    unmount();
    expect(removed.mock.calls.some(([type]) => type === "mousemove")).toBe(true);
  });

  it("starts nothing when the view goes away before the browser has its picture of the chip", () => {
    const added = vi.spyOn(window, "addEventListener");
    const { result, unmount } = renderHook(() => useDrag(callbacks));
    result.current.actions.dragStart(what, start());
    unmount();
    vi.advanceTimersByTime(10);
    expect(added.mock.calls.some(([type]) => type === "mousemove")).toBe(false);
  });

  it("stops a page turning that was waiting when the view goes away", () => {
    const { result, unmount } = renderHook(() => useDrag(callbacks));
    result.current.actions.dragStep(1, { dataTransfer: { types: [DATE_DRAG], dropEffect: "" }, preventDefault: vi.fn() } as never);
    unmount();
    vi.advanceTimersByTime(5000);
    expect(callbacks.turn).not.toHaveBeenCalled();
  });
});
