// Where each page's saving stands: only pages that are not saved are kept, so the map does not grow with every page opened.

import { beforeEach, describe, expect, it } from "vitest";

import { useShell } from "./store";

beforeEach(() => useShell.setState({ saveStates: {} }));

describe("the save states of pages", () => {
  it("keep a page while it is edited, saving or failed, and forget it once it is saved", () => {
    const set = useShell.getState().setSaveState;
    set("a.md", "edited");
    set("b.md", "failed");
    expect(useShell.getState().saveStates).toEqual({ "a.md": "edited", "b.md": "failed" });
    set("a.md", "saved");
    expect(useShell.getState().saveStates).toEqual({ "b.md": "failed" });
    // A page never edited, or saved twice, changes nothing.
    const before = useShell.getState().saveStates;
    set("never.md", "saved");
    set("a.md", "saved");
    expect(useShell.getState().saveStates).toBe(before);
  });
});
