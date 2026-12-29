// What was worked on, as Home's "Go on with" and its week know it.

import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { usePeek } from "../peek/store";
import { derive } from "./store-layout";
import { useWorkspace } from "./store";
import { initialLayout } from "./tabs";
import { READ_MS, watchWork } from "./work-watch";
import { followWorked, forgetWorked, keepPlaceOf, MOST, readWorked, setAside, setWorkPinned, withWork, worked, workedOn, workOf, type Worked } from "./worked";

const DAY = 86_400_000;
const NOON = new Date(2026, 2, 10, 12).getTime();
const paths = () => worked().map((one) => one.path);

beforeEach(() => {
  localStorage.clear();
  forgetWorked();
  useShell.setState({ saveStates: {} });
  usePeek.setState({ peek: null });
  useWorkspace.setState({ ...derive(initialLayout()) });
});
afterEach(() => void vi.useRealTimers());

describe("what was worked on", () => {
  it("has the last one in front, and every day it was worked on", () => {
    let list = withWork([], "library/a.md", "wrote", NOON - DAY);
    list = withWork(list, "library/b.md", "wrote", NOON - 1000);
    list = withWork(list, "library/a.md", "read", NOON);
    expect(list.map((one) => one.path)).toEqual(["library/a.md", "library/b.md"]);
    expect(list[0]).toMatchObject({ by: "read", days: ["2026-03-10", "2026-03-09"] });
    expect(workOf(list, "2026-03-09").map((one) => one.path)).toEqual(["library/a.md"]);
  });

  it("stays something written in when it is read the same day", () => {
    expect(withWork(withWork([], "library/a.md", "wrote", NOON), "library/a.md", "read", NOON + 5)[0]!.by).toBe("wrote");
  });

  it("keeps the pinned ones when it is full", () => {
    let list: Worked[] = withWork([], "library/kept.md", "wrote", NOON).map((one) => ({ ...one, pinned: true as const }));
    for (let i = 0; i < MOST + 10; i++) list = withWork(list, `library/${i}.md`, "wrote", NOON + i);
    expect(list).toHaveLength(MOST);
    expect(list.at(-1)!.path).toBe("library/kept.md");
  });

  it("is set aside until it is worked on again, and pinned or not", () => {
    workedOn("library/a.md", "wrote");
    setAside("library/a.md", true);
    expect(worked()[0]!.aside).toBeGreaterThan(0);
    workedOn("library/a.md", "wrote");
    expect(worked()[0]!.aside).toBeUndefined();
    setWorkPinned("library/a.md", true);
    expect(worked()[0]!.pinned).toBe(true);
    setWorkPinned("library/a.md", false);
    expect(worked()[0]!.pinned).toBeUndefined();
  });

  it("follows what moves, and keeps the place only of what was worked on", () => {
    workedOn("library/a.md", "wrote");
    keepPlaceOf("library/a.md", { caret: 4, scroll: 10, line: "words" });
    keepPlaceOf("library/seen.md", { caret: 1, scroll: 1 });
    followWorked(new Map([["library/a.md", "projects/x/a.md"]]));
    expect(worked()).toEqual([expect.objectContaining({ path: "projects/x/a.md", place: { caret: 4, scroll: 10, line: "words" } })]);
  });

  it("passes over what cannot be read", () => {
    expect(readWorked({ path: 3, at: 1 })).toBeNull();
    expect(readWorked({ path: "library/a.md", at: 1, by: "?", days: [1, "2026-03-10"], place: "no" })).toEqual({ path: "library/a.md", at: 1, by: "wrote", days: ["2026-03-10"] });
  });
});

describe("noticing work", () => {
  it("counts the person's own edits, and nothing that only changed", () => {
    const stop = watchWork();
    act(() => useShell.getState().setSaveState("library/a.md", "edited"));
    act(() => useShell.getState().setSaveState("library/b.md", "saving"));
    act(() => useShell.getState().setSaveState("templates/t.md", "edited"));
    expect(paths()).toEqual(["library/a.md"]);
    stop();
    act(() => useShell.getState().setSaveState("library/c.md", "edited"));
    expect(paths()).toEqual(["library/a.md"]);
  });

  it("counts reading once it took a minute with a hand on it, not a look", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const stop = watchWork();
    usePeek.setState({ peek: { path: "library/a.md" } as never });
    vi.advanceTimersByTime(READ_MS / 2);
    expect(paths()).toEqual([]);
    window.dispatchEvent(new Event("pointermove"));
    vi.advanceTimersByTime(READ_MS);
    expect(worked()).toEqual([expect.objectContaining({ path: "library/a.md", by: "read" })]);
    // Nobody there: it does not count on.
    const at = worked()[0]!.at;
    vi.advanceTimersByTime(10 * READ_MS);
    expect(worked()[0]!.at - at).toBeLessThan(2 * READ_MS);
    stop();
    vi.restoreAllMocks();
  });
});
