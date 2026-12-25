// The key back to where you last typed, in tabs that are open, closed or in another pane.

import { beforeEach, describe, expect, it } from "vitest";

import { goToLastTyped } from "./last-typed";
import { usePageJump } from "./page/jump";
import { forgetTyped, typedAt } from "./page/typed-spots";
import { MemoryVault } from "./preview/memory-vault";
import { useWorkspace } from "./store";

const ws = () => useWorkspace.getState();
const type = (path: string, caret: number) => typedAt({ place: { view: "page", path }, caret });
const page = (title: string) => `---\ntitle: ${title}\n---\nWords.\n`;

beforeEach(async () => {
  localStorage.clear();
  await ws().connect({ client: new MemoryVault({ "library/a.md": page("A"), "library/b.md": page("B") }) });
  useWorkspace.setState({ toasts: [] });
  forgetTyped();
});

describe("going to where you last typed", () => {
  it("opens a page whose tab was closed again, with the caret, and leaves the page being read", () => {
    ws().openPath("library/a.md");
    type("library/a.md", 4);
    ws().closeTab();
    ws().openPath("library/b.md");
    goToLastTyped();
    expect(ws().place).toEqual({ view: "page", path: "library/a.md" });
    expect(usePageJump.getState().jump).toMatchObject({ path: "library/a.md", caret: 4 });
    expect(ws().layout.panes[0]!.tabs.map((t) => t.place.path)).toContain("library/b.md");
  });

  it("goes to the pane that shows it, rather than opening it twice", () => {
    ws().openPath("library/a.md");
    type("library/a.md", 4);
    ws().splitRight({ view: "page", path: "library/b.md" });
    const [left] = ws().layout.panes;
    const tabs = ws().layout.panes.flatMap((p) => p.tabs).length;
    goToLastTyped();
    expect(ws().layout.focus).toBe(left!.id);
    expect(ws().layout.panes.flatMap((p) => p.tabs)).toHaveLength(tabs);
  });

  it("passes over a page that was trashed, and says when there is nowhere", async () => {
    type("library/a.md", 1);
    await ws().trash("library/a.md");
    goToLastTyped();
    expect(ws().toasts.at(-1)?.text).toBe("You have not typed anything since the window opened");
  });
});
