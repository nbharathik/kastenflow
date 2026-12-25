import { afterEach, expect, it, vi } from "vitest";

import { rowsWent, wentTo } from "./went";

afterEach(() => void vi.useRealTimers());

it("says where a page went for a moment, over two steps and back again", () => {
  vi.useFakeTimers();
  rowsWent(new Map([["a.md", "b.md"]]));
  rowsWent(new Map([["b.md", "c/b.md"]]));
  expect(wentTo("a.md")).toBe("c/b.md");
  rowsWent(new Map([["c/b.md", "a.md"]]));
  expect(wentTo("c/b.md")).toBe("a.md");
  expect(wentTo("a.md")).toBeNull();
  // Later another page may have the old path.
  vi.advanceTimersByTime(4000);
  expect(wentTo("c/b.md")).toBeNull();
});
