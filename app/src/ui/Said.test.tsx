import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Announcer } from "../shell/Announcer";
import { Said } from "./Said";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const heard = () => [...document.querySelectorAll("[data-say] > p")].map((p) => p.textContent);

it("says what changed once it has settled, and not what was there from the start", () => {
  const drawn = (n: number) => (
    <>
      <Announcer />
      <Said about="count">{n} of 12</Said>
    </>
  );
  const { rerender } = render(drawn(1));
  act(() => void vi.advanceTimersByTime(1000));
  expect(heard()).toEqual([]);
  rerender(drawn(2));
  act(() => void vi.advanceTimersByTime(200));
  rerender(drawn(3));
  act(() => void vi.advanceTimersByTime(600));
  expect(heard()).toEqual(["3 of 12"]);
  expect(document.querySelectorAll("[aria-live]")).toHaveLength(2);
});
