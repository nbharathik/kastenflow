// What is fetched ahead: a thing rested on or pressed, once, a few at a time.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createPrefetcher, REST_MS } from "./usePrefetch";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("fetches after a short rest, not on the way past, and never what is open or was just fetched", async () => {
  const load = vi.fn();
  const ahead = createPrefetcher(load, (id) => id === "open");
  ahead.rest("a");
  ahead.rest("b");
  await vi.advanceTimersByTimeAsync(REST_MS);
  expect(load.mock.calls).toEqual([["b"]]);
  ahead.rest("c");
  ahead.leave();
  ahead.rest("open");
  await vi.advanceTimersByTimeAsync(REST_MS);
  ahead.now("b");
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenCalledTimes(1);
});

it("runs three at a time, lets a press past them, and tries again what failed", async () => {
  const load = vi.fn((id: string) => (id === "bad" ? Promise.reject(new Error("gone")) : new Promise(() => {})));
  const ahead = createPrefetcher(load);
  ahead.now("bad");
  await vi.advanceTimersByTimeAsync(0);
  ahead.now("bad");
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenCalledTimes(2);
  for (const id of ["a", "b", "c", "d"]) {
    ahead.rest(id);
    await vi.advanceTimersByTimeAsync(REST_MS);
  }
  expect(load.mock.calls.slice(2)).toEqual([["a"], ["b"], ["c"]]);
  ahead.now("d");
  await vi.advanceTimersByTimeAsync(0);
  expect(load).toHaveBeenLastCalledWith("d");
});
