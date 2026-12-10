import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mark, nextMark, onMark, painted, setTracing, tracing } from "./trace";

describe("trace", () => {
  beforeEach(() => {
    performance.clearMarks();
  });
  afterEach(() => {
    setTracing(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is a no-op while off", () => {
    expect(tracing()).toBe(false);
    mark("open:wanted", "a.md");
    expect(performance.getEntriesByName("kasten:open:wanted")).toHaveLength(0);
  });

  it("carries the path", () => {
    setTracing(true);
    mark("open:read", "notes/a.md");
    const [entry] = performance.getEntriesByName("kasten:open:read");
    expect((entry as PerformanceMark).detail).toEqual({ path: "notes/a.md" });
  });

  it("resolves for the right path and ignores others", async () => {
    setTracing(true);
    const wanted = nextMark("open:loaded", { path: "b.md" });
    mark("open:loaded", "a.md");
    let settled = false;
    void wanted.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    mark("open:loaded", "b.md");
    const time = await wanted;
    expect(typeof time).toBe("number");
  });

  it("tells listeners of each mark until they stop", () => {
    setTracing(true);
    const seen: string[] = [];
    const stop = onMark((name, path) => seen.push(`${name}:${path}`));
    mark("open:wanted", "a.md");
    stop();
    mark("open:wanted", "b.md");
    expect(seen).toEqual(["open:wanted:a.md"]);
  });

  it("rejects after the timeout", async () => {
    vi.useFakeTimers();
    setTracing(true);
    const pending = nextMark("save:written", { timeoutMs: 500 });
    const caught = expect(pending).rejects.toThrow("save:written");
    await vi.advanceTimersByTimeAsync(501);
    await caught;
  });

  it("marks painted after two frames", () => {
    setTracing(true);
    const queue: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => queue.push(cb));
    painted("a.md");
    expect(performance.getEntriesByName("kasten:open:painted")).toHaveLength(0);
    queue.shift()?.(0);
    expect(performance.getEntriesByName("kasten:open:painted")).toHaveLength(0);
    queue.shift()?.(0);
    expect(performance.getEntriesByName("kasten:open:painted")).toHaveLength(1);
  });
});
