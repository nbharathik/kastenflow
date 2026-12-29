import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HOLD_MS, useReorder } from "./use-reorder";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Parts({ onMove }: { onMove(from: number, to: number): void }) {
  const { list, onPointerDown } = useReorder<HTMLDivElement>("x", onMove);
  return (
    <div ref={list} onPointerDown={onPointerDown}>
      {["One", "Two", "Three"].map((name) => (
        <span key={name} data-reorder="">
          {name}
        </span>
      ))}
    </div>
  );
}

function open() {
  const onMove = vi.fn();
  render(<Parts onMove={onMove} />);
  ["One", "Two", "Three"].forEach((name, i) => (screen.getByText(name).getBoundingClientRect = () => ({ left: i * 100, width: 100, top: 0, height: 20, right: i * 100 + 100, bottom: 20 }) as DOMRect));
  return onMove;
}
const press = (pointerType: string) => fireEvent.pointerDown(screen.getByText("One"), { button: 0, clientX: 50, pointerType });
const go = (clientX: number) => fireEvent.pointerMove(window, { clientX });

describe("parts put in another order", () => {
  it("follow the mouse at once", () => {
    const onMove = open();
    press("mouse");
    go(210);
    fireEvent.pointerUp(window);
    expect(onMove).toHaveBeenCalledWith(0, 1);
  });

  it("follow a finger that rested on them, and the row does not scroll then", () => {
    const onMove = open();
    press("touch");
    expect(fireEvent.touchMove(screen.getByText("One"))).toBe(true);
    act(() => vi.advanceTimersByTime(HOLD_MS));
    expect(screen.getByText("One").dataset.held).toBe("");
    expect(fireEvent.touchMove(screen.getByText("One"))).toBe(false);
    go(260);
    fireEvent.pointerUp(window);
    expect(onMove).toHaveBeenCalledWith(0, 2);
    expect(screen.getByText("One").dataset.held).toBeUndefined();
  });

  it("stay where they are when the finger scrolls", () => {
    const onMove = open();
    press("touch");
    go(210);
    act(() => vi.advanceTimersByTime(HOLD_MS));
    go(260);
    fireEvent.pointerUp(window);
    expect(onMove).not.toHaveBeenCalled();
  });
});
