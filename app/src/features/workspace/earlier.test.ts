import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { earlierTabs, keepPane, keepWindow, keepYesterday } from "./earlier";
import type { Layout, Pane, Place } from "./layout";
import { openVaultWindow } from "./vault-window";

const pane = (id: string, ...paths: string[]): Pane => ({
  id,
  active: `${id}0`,
  tabs: paths.map((path, i) => ({ id: `${id}${i}`, place: { view: "page", path } as Place, back: [], forward: [], pinned: false })),
});
const layout = (...panes: Pane[]): Layout => ({ panes, focus: panes[0]!.id, closed: [] });
const paths = () => earlierTabs().map((e) => e.set.tabs.map((t) => t.place.path));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date("2026-03-02T10:00:00") });
  openVaultWindow(`/vault-${Math.random()}`);
});
afterEach(() => vi.useRealTimers());

describe("earlier tabs", () => {
  it("keeps a closed pane's tabs, the same ones once and the newest first", () => {
    keepPane(pane("a", "library/a.md", "library/b.md"), []);
    keepPane(pane("b", "library/c.md"), []);
    keepPane(pane("a", "library/a.md", "library/b.md"), []);
    expect(paths()).toEqual([["library/a.md", "library/b.md"], ["library/c.md"]]);
  });

  it("keeps the panes of a whole window, and nothing of Home alone", () => {
    keepWindow(layout(pane("a", "library/a.md"), pane("b", "library/b.md")), []);
    keepPane({ ...pane("c", "x"), tabs: [{ id: "c0", place: { view: "home" }, back: [], forward: [], pinned: false }] }, []);
    expect(earlierTabs()).toHaveLength(1);
    expect(earlierTabs()[0]!.set.layout?.panes).toHaveLength(2);
  });

  it("puts yesterday's tabs aside once, and forgets them after seven days", () => {
    const open = layout(pane("a", "library/a.md"));
    keepYesterday(open, [], true);
    expect(paths()).toEqual([]);
    vi.setSystemTime(new Date("2026-03-03T08:00:00"));
    keepYesterday(open, []);
    keepYesterday(open, []);
    expect(paths()).toEqual([["library/a.md"]]);
    vi.setSystemTime(new Date("2026-03-11T08:00:00"));
    expect(paths()).toEqual([]);
  });
});
