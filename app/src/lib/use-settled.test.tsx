import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSettled } from "./use-settled";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it("gives the first value at once, and a new one only once it has stood still", async () => {
  const { result, rerender } = renderHook(({ value }) => useSettled(value), { initialProps: { value: "a" } });
  expect(result.current).toBe("a");
  for (const value of ["ab", "abc", "abcd"]) {
    rerender({ value });
    await wait(200);
    expect(result.current).toBe("a");
  }
  await wait(400);
  expect(result.current).toBe("abcd");
});

it("leaves nothing to run when what asked for it is gone", async () => {
  const { rerender, unmount } = renderHook(({ value }) => useSettled(value), { initialProps: { value: "a" } });
  rerender({ value: "b" });
  await wait(320);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
