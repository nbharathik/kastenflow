// Rows slide from where they were to where they are, new rows fade in, and
// nothing is measured or moved while motion is off.

import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flipMoves, useFlip } from "./flip";

const animate = vi.fn(() => ({ cancel() {} }));
/** Every row is 30 pixels tall, and stands where the page has it. */
const ROW = 30;
/** How far a row is through a slide, on top of that. */
let sliding: Record<string, number> = {};

function List({ keys }: { keys: string[] }) {
  const box = useRef<HTMLUListElement>(null);
  useFlip(box, keys.join(","));
  return (
    <ul ref={box}>
      {keys.map((key) => (
        <li key={key} data-flip={key} />
      ))}
    </ul>
  );
}

beforeEach(() => {
  animate.mockClear();
  sliding = {};
  (HTMLElement.prototype as unknown as { animate: typeof animate }).animate = animate;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const top = this.dataset.flip ? [...this.parentElement!.children].indexOf(this) * ROW + (sliding[this.dataset.flip] ?? 0) : 0;
    return { left: 0, top, right: 0, bottom: top + ROW, width: 0, height: ROW, x: 0, y: top, toJSON() {} } as DOMRect;
  });
  document.documentElement.dataset.motion = "on";
});
afterEach(() => {
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as unknown as { animate?: typeof animate }).animate;
  delete document.documentElement.dataset.motion;
});

describe("flipMoves", () => {
  it("lists rows that moved by more than a pixel or two, and rows that are new", () => {
    const moves = flipMoves(
      new Map([["a", { x: 0, y: 0 }], ["b", { x: 0, y: 30 }], ["c", { x: 0, y: 60 }]]),
      new Map([["a", { x: 0, y: 1 }], ["b", { x: 0, y: 0 }], ["d", { x: 0, y: 30 }]]),
    );
    expect(moves).toEqual([
      { key: "b", dx: 0, dy: 30, fresh: false },
      { key: "d", dx: 0, dy: 0, fresh: true },
    ]);
  });
});

describe("useFlip", () => {
  it("does not animate the first draw", () => {
    render(<List keys={["a", "b"]} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("slides the rows below a removed row up from where they were", () => {
    const view = render(<List keys={["a", "b", "c"]} />);
    view.rerender(<List keys={["a", "c"]} />);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith([{ translate: "0px 30px" }, { translate: "0 0" }], expect.objectContaining({ duration: 140 }));
  });

  it("moves nothing while the person writes, and again from the next press on", () => {
    const view = render(<input aria-label="Filter" />);
    const list = render(<List keys={["a", "b", "c"]} />);
    const field = view.getByLabelText("Filter");
    fireEvent.keyDown(field, { key: "b" });
    fireEvent.input(field, { target: { value: "b" } });
    list.rerender(<List keys={["b", "c"]} />);
    expect(animate).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });
    list.rerender(<List keys={["c"]} />);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("fades a new row in", () => {
    const view = render(<List keys={["a"]} />);
    view.rerender(<List keys={["a", "b"]} />);
    expect(animate).toHaveBeenCalledWith([{ opacity: 0, translate: "0 4px" }, { opacity: 1, translate: "0 0" }], expect.anything());
  });

  it("turns a row round from where it stands when a second change comes mid-slide", () => {
    const view = render(<List keys={["a", "b", "c"]} />);
    animate.mockImplementation(() => ({ cancel: () => void (sliding = {}) }));
    view.rerender(<List keys={["a", "c"]} />);
    // Half-way up from 60 to 30, a new row takes the place above it.
    sliding = { c: 15 };
    animate.mockClear();
    view.rerender(<List keys={["a", "d", "c"]} />);
    expect(animate).toHaveBeenCalledWith([{ translate: "0px -15px" }, { translate: "0 0" }], expect.anything());
  });

  it("moves only the rows near the view in a list of thousands", () => {
    const many = Array.from({ length: 5000 }, (_, i) => `r${i}`);
    const view = render(<List keys={many} />);
    const measured = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    measured.mockClear();
    view.rerender(<List keys={many.slice(1)} />);
    expect(animate.mock.calls.length).toBeLessThan(80);
    expect(measured.mock.calls.length).toBeLessThan(200);
  });

  it("leaves the rows still while it is told to", () => {
    function Still({ keys }: { keys: string[] }) {
      const box = useRef<HTMLUListElement>(null);
      useFlip(box, keys.join(","), true);
      return (
        <ul ref={box}>
          {keys.map((key) => (
            <li key={key} data-flip={key} />
          ))}
        </ul>
      );
    }
    const view = render(<Still keys={["a", "b"]} />);
    view.rerender(<Still keys={["b"]} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does nothing while motion is off", () => {
    document.documentElement.dataset.motion = "off";
    const view = render(<List keys={["a", "b"]} />);
    view.rerender(<List keys={["b"]} />);
    expect(animate).not.toHaveBeenCalled();
  });
});
