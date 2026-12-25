// The one clock of the widgets: on the turn of the second, for those who look,
// and at rest while nobody can see it.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTick, type TickUnit } from "./tick";

let draws = 0;
function Shown({ unit, on = true }: { unit: TickUnit; on?: boolean }) {
  const at = useTick(unit, on);
  draws++;
  return <p>{new Date(at).toISOString().slice(11, 19)}</p>;
}
const time = () => screen.getAllByText(/:/).map((el) => el.textContent);
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
function show(state: "hidden" | "visible"): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

beforeEach(() => {
  draws = 0;
  vi.useFakeTimers({ now: new Date("2026-12-08T09:30:58.400Z") });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the clock", () => {
  it("turns with the second and the minute, by one timer", () => {
    render(
      <>
        <Shown unit="second" />
        <Shown unit="second" />
        <Shown unit="minute" />
      </>,
    );
    expect(time()).toEqual(["09:30:58", "09:30:58", "09:30:00"]);
    expect(vi.getTimerCount()).toBe(1);
    pass(599);
    expect(time()[0]).toBe("09:30:58");
    pass(1);
    expect(time()[0]).toBe("09:30:59");
    pass(1000);
    expect(time()).toEqual(["09:31:00", "09:31:00", "09:31:00"]);
  });

  it("rests while the window is hidden, and is right the moment it is back", () => {
    render(<Shown unit="second" />);
    show("hidden");
    expect(vi.getTimerCount()).toBe(0);
    const before = draws;
    pass(3_600_000);
    expect(draws).toBe(before);
    show("visible");
    expect(time()).toEqual(["10:30:58"]);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("has no timer when nobody looks", () => {
    const { rerender, unmount } = render(<Shown unit="second" />);
    rerender(<Shown unit="second" on={false} />);
    expect(vi.getTimerCount()).toBe(0);
    rerender(<Shown unit="second" />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
