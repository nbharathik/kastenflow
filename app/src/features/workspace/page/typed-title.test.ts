import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { PageSession } from "./page-session";
import { titleSettled, typeTitle, useTypedTitle, useTypedTitles } from "./typed-title";

const session = { path: "library/untitled.md" } as PageSession;

afterEach(() => useTypedTitles.setState({ typed: null }));

describe("a title being typed", () => {
  it("is known for its own page alone, key by key, and not while the field is empty", () => {
    const own = renderHook(() => useTypedTitle("library/untitled.md")).result;
    const other = renderHook(() => useTypedTitle("library/other.md")).result;
    act(() => typeTitle(session, "Tr"));
    act(() => typeTitle(session, "Trip "));
    expect([own.current, other.current]).toEqual(["Trip", null]);
    act(() => typeTitle(session, " "));
    expect(own.current).toBeNull();
  });

  it("stays when a save ends that was asked for before the last keys", () => {
    typeTitle(session, "Trip");
    const { typed } = useTypedTitles.getState();
    typeTitle(session, "Trip plan");
    titleSettled(session, typed);
    expect(useTypedTitles.getState().typed?.title).toBe("Trip plan");
    titleSettled(session);
    expect(useTypedTitles.getState().typed).toBeNull();
  });
});
