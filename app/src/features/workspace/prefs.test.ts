// Page text size in the stored preferences: four sizes, and the old
// "Small text" switch carried over as the small one.

import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kasten.prefs";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

/** The preferences as a window opening now would read them. */
async function open(stored?: unknown) {
  if (stored !== undefined) localStorage.setItem(KEY, JSON.stringify(stored));
  return (await import("./prefs")).usePrefs;
}

const kept = () => JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;

describe("page text size", () => {
  it("is normal when nothing was stored", async () => {
    expect((await open()).getState().textSize).toBe("normal");
  });

  it("carries the old Small text switch over as the small size, and stops keeping the switch", async () => {
    const prefs = await open({ smallText: true, font: "serif" });
    expect(prefs.getState().textSize).toBe("small");
    expect(prefs.getState().font).toBe("serif");
    expect("smallText" in prefs.getState()).toBe(false);
    prefs.getState().set({ spellcheck: false });
    expect(kept()).toMatchObject({ textSize: "small", font: "serif" });
    expect(kept()).not.toHaveProperty("smallText");
  });

  it("reads the old switch turned off as normal", async () => {
    expect((await open({ smallText: false })).getState().textSize).toBe("normal");
  });

  it("keeps each of the four sizes", async () => {
    for (const size of ["small", "normal", "large", "xl"] as const) {
      vi.resetModules();
      localStorage.clear();
      const prefs = await open();
      prefs.getState().set({ textSize: size });
      expect(kept().textSize).toBe(size);
      vi.resetModules();
      expect((await import("./prefs")).usePrefs.getState().textSize).toBe(size);
    }
  });

  it("prefers a stored size to the old switch, and ignores a size it does not know", async () => {
    expect((await open({ textSize: "large", smallText: true })).getState().textSize).toBe("large");
    vi.resetModules();
    localStorage.clear();
    expect((await open({ textSize: "huge", smallText: true })).getState().textSize).toBe("small");
    vi.resetModules();
    localStorage.clear();
    expect((await open({ textSize: 18 })).getState().textSize).toBe("normal");
  });
});

describe("how pages open", () => {
  it("starts with the usual for what settings saved by 1.2.5 do not have, and keeps what they do", async () => {
    const prefs = await open({ pageLinksOpen: "stack", peekMode: "side", newTabs: true });
    expect(prefs.getState()).toMatchObject({ pageLinksOpen: "stack", peekMode: "side", newTabs: true, sidebarOpens: null, projectOverview: "panel", openButton: true });
  });

  it("takes the usual for a value it does not know", async () => {
    const prefs = await open({ sidebarOpens: "sideways", projectOverview: "attic", openButton: "no" });
    expect(prefs.getState()).toMatchObject({ sidebarOpens: null, projectOverview: "panel", openButton: true });
  });
});

describe("pages that may belong here", () => {
  it("are offered unless somebody turned them off, whatever else was saved", async () => {
    for (const [saved, on] of [[undefined, true], [{ font: "serif" }, true], [{ comeBack: "no" }, true], [{ comeBack: false }, false]] as const) {
      vi.resetModules();
      localStorage.clear();
      expect((await open(saved)).getState().comeBack).toBe(on);
    }
  });
});

describe("two windows", () => {
  it("a change in one leaves what another changed meanwhile", async () => {
    const own = await open({ font: "serif", sidebarWidth: 240 });
    localStorage.setItem(KEY, JSON.stringify({ ...kept(), sidebarWidth: 300, accent: "green" }));
    own.getState().set({ font: "mono" });
    expect(kept()).toMatchObject({ font: "mono", sidebarWidth: 300, accent: "green" });
  });
});
