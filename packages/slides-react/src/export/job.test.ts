// @vitest-environment node
import { describe, expect, it } from "vitest";

import { type Progress, eachOf, roomFor } from "./job.ts";

const items = Array.from({ length: 10 }, (_, i) => i);

describe("work on many pictures", () => {
  it("is done for every one, a few at a time, and says how far it is", async () => {
    const seen: number[] = [];
    const told: Progress[] = [];
    let busy = 0;
    let most = 0;
    const work = async (item: number) => {
      most = Math.max(most, ++busy);
      await Promise.resolve();
      seen.push(item);
      busy -= 1;
    };
    await eachOf(items, "Reading the pictures", work, { progress: (now) => told.push(now) });
    expect(seen.sort((a, b) => a - b)).toEqual(items);
    expect(most).toBe(4);
    expect(told[0]).toEqual({ doing: "Reading the pictures", done: 0, total: 10 });
    expect(told.map((now) => now.done)).toEqual([0, ...items.map((i) => i + 1)]);
  });

  it("stops when it is cancelled, and starts no more of them", async () => {
    const stop = new AbortController();
    const seen: number[] = [];
    const work = async (item: number) => {
      seen.push(item);
      await Promise.resolve();
      if (item === 3) stop.abort();
    };
    await expect(eachOf(items, "Reading the pictures", work, { signal: stop.signal })).rejects.toThrow();
    expect(seen.length).toBeLessThan(items.length);
  });

  it("ends with the first that fails, and starts no more of them", async () => {
    const seen: number[] = [];
    const work = async (item: number) => {
      seen.push(item);
      await Promise.resolve();
      if (item === 1) throw new Error("Too large.");
    };
    await expect(eachOf(items, "Reading the pictures", work)).rejects.toThrow("Too large.");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen.length).toBeLessThan(items.length);
  });

  it("is nothing to do for no pictures, and says nothing of it", async () => {
    const told: Progress[] = [];
    await eachOf([], "Reading the pictures", async () => undefined, { progress: (now) => told.push(now) });
    expect(told).toEqual([]);
  });
});

describe("the room in a file", () => {
  it("is counted, and more than it holds is said in words", () => {
    const add = roomFor("Too large.", 100);
    add(60);
    add(40);
    expect(() => add(1)).toThrow("Too large.");
  });
});
