// A sidebar row that holds the open page is open by itself, and a person can still close it: the choice wins over the page they are on.

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useExpanded } from "./PageTree";

describe("a row that holds the open page", () => {
  it("is open by itself, closes when the person closes it, and opens again when they open it", () => {
    const { result, rerender } = renderHook(({ auto }) => useExpanded("library/holder.md", auto), { initialProps: { auto: true } });
    expect(result.current[0]).toBe(true);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(false);
    // Still holding the open page: it stays closed.
    rerender({ auto: true });
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
  });

  it("is closed when it holds nothing the person is on, until they open it", () => {
    const { result } = renderHook(() => useExpanded("library/other.md", false));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(true);
  });
});
