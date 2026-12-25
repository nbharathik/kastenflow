import { describe, expect, it } from "vitest";

import { moveTabTo, splitOff } from "./tab-moves";
import { currentTab, focusPane, goBack, initialLayout, navigate, openTab, split, togglePin, type Layout, type Place } from "./tabs";

const page = (path: string): Place => ({ view: "page", path });
const open = (layout: Layout) => layout.panes.map((p) => p.tabs.map((t) => t.place.path ?? t.place.view));
const shown = (layout: Layout) => currentTab(layout).place.path ?? currentTab(layout).place.view;

/** Left: a.md, then b.md with a way back to a.md, pinned. Right: x.md. */
function two() {
  let l = openTab(navigate(initialLayout(), page("a.md")), page("first.md"));
  l = navigate(l, page("b.md"));
  const moving = currentTab(l);
  l = togglePin(l, l.focus, moving.id);
  l = split(l, page("x.md"));
  const [left, right] = l.panes;
  return { l, left: left!, right: right!, moving };
}

describe("dragging a tab", () => {
  it("to another pane takes its steps and its pin along, and leaves no copy", () => {
    const { l, left, right, moving } = two();
    const moved = moveTabTo(l, left.id, moving.id, right.id, 1);
    expect(open(moved)).toEqual([["a.md"], ["b.md", "x.md"]]);
    expect(currentTab(moved)).toEqual({ ...moving, pinned: true });
    expect(shown(goBack(moved))).toBe("first.md");
    expect(shown(goBack(goBack(moved)))).toBe("a.md");
    // The page opened from it still goes back to it, where it is now.
    const x = moved.panes[1]!.tabs[1]!;
    const back = goBack({ ...moved, panes: moved.panes.map((p) => (p.id === right.id ? { ...p, active: x.id } : p)) });
    expect(currentTab(back).id).toBe(moving.id);
  });

  it("to a pane that shows the same page takes that tab's place", () => {
    const { l, left, right, moving } = two();
    const twice = openTab(focusPane(l, right.id), page("b.md"));
    const moved = moveTabTo(twice, left.id, moving.id, right.id, 2);
    expect(open(moved)).toEqual([["a.md"], ["b.md", "x.md"]]);
    expect(currentTab(moved).id).toBe(moving.id);
  });

  it("closes the pane it was alone in", () => {
    const { l, left, right } = two();
    const moved = moveTabTo(l, right.id, right.active, left.id, 0);
    expect(open(moved)).toEqual([["b.md", "x.md", "a.md"]]);
    expect(shown(moved)).toBe("x.md");
    expect(moved.panes[0]!.size).toBe(1);
  });

  it("out to a pane of its own does the same", () => {
    const { l, left, right, moving } = two();
    const off = splitOff(l, left.id, moving.id, left.id);
    expect(open(off)).toEqual([["a.md"], ["b.md"], ["x.md"]]);
    expect(currentTab(off)).toEqual({ ...moving, pinned: true });
    expect(shown(goBack(off))).toBe("first.md");
    // With three panes there is no room for a fourth: it goes to the one beside.
    const full = splitOff(openTab(off, page("c.md")), off.focus, currentTab(off).id, off.panes[1]!.id);
    expect(open(full)).toEqual([["a.md"], ["c.md"], ["b.md", "x.md"]]);
    // The only tab of a pane, dropped on that pane's own edge, stays and is shown twice.
    expect(open(splitOff(l, right.id, right.active, right.id))).toEqual([["b.md", "a.md"], ["x.md"], ["x.md"]]);
    // On another pane's edge it moves, and the pane it leaves closes.
    expect(open(splitOff(l, right.id, right.active, left.id))).toEqual([["b.md", "a.md"], ["x.md"]]);
  });
});
