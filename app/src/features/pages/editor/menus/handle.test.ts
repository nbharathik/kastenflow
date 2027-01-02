// The handle beside a block stands where one pressed. It does not follow the mouse, which crosses the text all the time: only where
// that rests, in the margin, a block offers its handle.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REST_MS } from "../../../../lib/motion";
import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
/** Each block is 30 high with 10 under it, and has 100 of margin at its left. */
const STEP = 40;
const TEXT = 200;
const MARGIN = 60;

const handle = () => editor.view.dom.parentElement!.querySelector<HTMLElement>(".kasten-block-handle")!;
/** The number of the block the handle stands beside; null while it is not there. */
const at = () => (handle().dataset.show === "true" ? Math.floor(Number(/, (-?\d+)px\)/.exec(handle().style.transform)![1]) / STEP) : null);
const send = (type: string, x: number, block: number, target: EventTarget = editor.view.dom.parentElement!) =>
  void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: block * STEP + 10 }));
const move = (x: number, block: number) => send("mousemove", x, block);
const rest = () => void vi.advanceTimersByTime(REST_MS);
function press(x: number, block: number): void {
  for (const type of ["pointerdown", "pointerup"]) send(type, x, block, editor.view.dom.children[block]!);
  rest();
}

beforeEach(() => {
  vi.useFakeTimers();
  editor.open("One\n\nTwo\n\nThree\n");
  const { view } = editor;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const number = this.parentElement === view.dom ? [...view.dom.children].indexOf(this) : -1;
    return number < 0 ? new DOMRect(100, 0, 300, 3 * STEP) : new DOMRect(100, number * STEP, 300, 30);
  });
  vi.spyOn(view, "posAtCoords").mockImplementation(({ top }) => {
    const block = view.dom.children[Math.min(2, Math.floor(top / STEP))]!;
    const pos = view.posAtDOM(block, 0);
    return { pos, inside: pos - 1 };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the handle beside a block", () => {
  it("does not come as the mouse passes over the text, nor as it rests there", () => {
    for (const block of [0, 1, 2]) move(TEXT, block);
    rest();
    expect(at()).toBeNull();
  });

  it("comes with a press on a block, stays there as the mouse goes on, and goes with the first letter", () => {
    press(TEXT, 1);
    expect(at()).toBe(1);
    move(TEXT, 2);
    rest();
    expect(at()).toBe(1);
    press(TEXT, 2);
    expect(at()).toBe(2);
    editor.press("Shift");
    expect(at()).toBe(2);
    editor.press("a");
    expect(at()).toBeNull();
  });

  it("comes where the mouse rests in the margin, and goes as it leaves", () => {
    move(MARGIN, 0);
    move(MARGIN, 1);
    expect(at()).toBeNull();
    rest();
    expect(at()).toBe(1);
    move(TEXT, 1);
    expect(at()).toBeNull();
  });

  it("goes with a press elsewhere in the window, and not with one in its menu", () => {
    const beside = document.body.appendChild(document.createElement("button"));
    const menu = document.body.appendChild(document.createElement("div"));
    menu.className = "kasten-menu";
    press(TEXT, 0);
    send("pointerdown", 900, 0, menu);
    expect(at()).toBe(0);
    send("pointerdown", 900, 0, beside);
    expect(at()).toBeNull();
    beside.remove();
    menu.remove();
  });
});
