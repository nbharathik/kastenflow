// The sideways scroll bar at the foot of something wide in a page: it moves
// the box, and goes along with it.

import { cleanup, fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AcrossBar } from "./AcrossBar";

/** As wide as the box is, and as what is in it. */
let wide = { box: 600, held: 1500 };

function Wide() {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={box} data-testid="box">
        <div>Wide</div>
      </div>
      <AcrossBar of={box} />
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => wide.box);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(420);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => wide.held);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  wide = { box: 600, held: 1500 };
});

function open() {
  const { container } = render(<Wide />);
  return { box: container.querySelector<HTMLElement>("[data-testid=box]")!, bar: container.querySelector<HTMLElement>(".ui-across")! };
}

describe("the bar under something wide in a page", () => {
  it("has as far to go as the box", () => {
    const { box, bar } = open();
    expect(bar.hasAttribute("data-needed")).toBe(true);
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("1500px");
    // Read by the head that stays in sight (across.css).
    expect(box.style.getPropertyValue("--tall")).toBe("420px");
  });

  it("is not there when nothing is cut off", () => {
    wide = { box: 600, held: 601 };
    expect(open().bar.hasAttribute("data-needed")).toBe(false);
  });

  it("moves the box, and moves along with it", () => {
    const { box, bar } = open();
    bar.scrollLeft = 300;
    fireEvent.scroll(bar);
    expect(box.scrollLeft).toBe(300);
    box.scrollLeft = 120;
    fireEvent.scroll(box);
    expect(bar.scrollLeft).toBe(120);
  });

  it("is nothing to stop at with the keyboard, or to read out", () => {
    const { bar } = open();
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.tabIndex).toBe(-1);
  });
});
