// A row comes from where it was let go, once, and only if that moved it; a
// carried copy is taken away whether or not it can glide.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dropOf, droppedAt, settleCopy } from "./drop";

const was = { x: 0, y: 90 };
const now = { x: 0, y: 30 };

describe("dropOf", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("tells once where the row was let go, and keeps the row's own side for what was not said", () => {
    droppedAt("a", { y: 42 });
    expect(dropOf("b", was, now)).toBeNull();
    expect(dropOf("a", was, now)).toEqual({ x: 0, y: 42 });
    expect(dropOf("a", was, now)).toBeNull();
  });

  it("waits for the list that moves the row", () => {
    droppedAt("a", { x: 5, y: 42 });
    expect(dropOf("a", now, now)).toBeNull();
    expect(dropOf("a", undefined, now)).toEqual({ x: 5, y: 42 });
  });

  it("forgets a drop that changed nothing", () => {
    droppedAt("a", { y: 42 });
    vi.advanceTimersByTime(2000);
    expect(dropOf("a", was, now)).toBeNull();
  });
});

describe("settleCopy", () => {
  it("takes the copy away at once where nothing can glide, and says so once", () => {
    const copy = document.body.appendChild(document.createElement("div"));
    const done = vi.fn();
    const end = settleCopy(copy, was, null, done);
    end();
    expect(copy.isConnected).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
