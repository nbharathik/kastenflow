// The room the chat dock shares with the panes follows the side stack and the AI panels as they change size by themselves.

import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSpace } from "./use-space";

class FakeObserver {
  static all: FakeObserver[] = [];
  readonly seen = new Set<Element>();
  constructor(readonly callback: () => void) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.seen.add(target);
  }
  unobserve() {}
  disconnect() {
    this.seen.clear();
  }
  /** The browser telling that something it watches changed size. */
  fire(target: Element) {
    if (this.seen.has(target)) this.callback();
  }
}

let last: { space: number; remeasure: () => void } = { space: 0, remeasure: () => {} };

function Harness({ stack = true, panels = true }: { stack?: boolean; panels?: boolean }) {
  const dock = useRef<HTMLElement>(null);
  last = useSpace(dock, true);
  return (
    <div data-testid="area">
      {stack && <div className="kasten-stack" />}
      {panels && <aside className="kasten-ai-panels" />}
      <aside ref={dock} />
    </div>
  );
}

/** What an element is made to measure. */
function size(element: Element, offsetWidth: number) {
  Object.defineProperty(element, "offsetWidth", { value: offsetWidth, configurable: true });
}

beforeEach(() => {
  FakeObserver.all = [];
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the room beside the dock", () => {
  it("is the area less the side stack and the AI panels, and follows either when it changes size by itself", () => {
    const { container } = render(<Harness />);
    const stack = container.querySelector(".kasten-stack")!;
    const panels = container.querySelector(".kasten-ai-panels")!;
    expect(last.space).toBe(1000);
    const watchers = FakeObserver.all;
    // Each of them is watched, as well as the area.
    expect(watchers.some((w) => w.seen.has(stack))).toBe(true);
    expect(watchers.some((w) => w.seen.has(panels))).toBe(true);

    size(stack, 200);
    act(() => watchers.forEach((w) => w.fire(stack)));
    expect(last.space).toBe(800);
    size(panels, 300);
    act(() => watchers.forEach((w) => w.fire(panels)));
    expect(last.space).toBe(500);
  });

  it("measures again at once when asked, for what the watching cannot see", () => {
    const { container } = render(<Harness />);
    size(container.querySelector(".kasten-stack")!, 120);
    expect(last.space).toBe(1000);
    act(() => last.remeasure());
    expect(last.space).toBe(880);
  });

  it("watches a part that opens after the dock, as it does for the first measure", () => {
    const view = render(<Harness stack={false} panels={false} />);
    expect(last.space).toBe(1000);
    view.rerender(<Harness stack panels={false} />);
    const stack = view.container.querySelector(".kasten-stack")!;
    size(stack, 150);
    // The area's own child list changed: that measure finds the stack and watches it.
    act(() => last.remeasure());
    expect(last.space).toBe(850);
    size(stack, 250);
    act(() => FakeObserver.all.forEach((w) => w.fire(stack)));
    expect(last.space).toBe(750);
  });
});
