// A new default reaches the people who already use the app once, by a move
// of their saved settings, and never again after that.

import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kasten.prefs";
const VERSION = "kasten.prefs.version";

/** What 1.2.5 saved for someone who had only pinned a page: every setting, with its default of then. */
const FROM_125 = {
  font: "default", textSize: "normal", pageWidth: "normal", spellcheck: true, accent: "blue", favourites: [], projectOrder: [], pinnedProjects: [],
  journalDays: true, peekMode: "center", newTabs: false, homeSections: null, homeFilter: "all", homeProject: null, homeLayout: "list", tabSets: [],
  calendarShow: { journal: true, dated: true, tasks: true, mentions: true, made: false }, weekStart: 1, sidebarWidth: 240, motion: "system",
  foldedSections: [], pageLinksOpen: "here", rightReplaces: true, plusOpensRight: false, sidebarShowCards: false, pinnedPages: ["library/a.md"],
  navPinned: null, moreViews: false, propsFold: "auto", propsFolded: {}, keepTabs: 3, subItemsOpen: {}, agentTint: false,
};

/** The app starts: it reads what is saved. */
async function start() {
  vi.resetModules();
  return (await import("./prefs")).usePrefs;
}
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
const opens = (prefs: Awaited<ReturnType<typeof start>>) => [prefs.getState().peekMode, prefs.getState().rightReplaces];

beforeEach(() => localStorage.clear());

describe("saved settings and new defaults", () => {
  it("moves the settings 1.2.5 saved once: pages open in full, and to the right adds a tab", async () => {
    localStorage.setItem(KEY, JSON.stringify(FROM_125));
    expect(opens(await start())).toEqual(["full", false]);
    // Nothing else changes, and the move is on the disk at once.
    expect(saved()).toEqual({ ...FROM_125, peekMode: "full", rightReplaces: false, statusBar: true });
    expect(opens(await start())).toEqual(["full", false]);
  });

  it("keeps a side peek, which somebody chose", async () => {
    localStorage.setItem(KEY, JSON.stringify({ ...FROM_125, peekMode: "side" }));
    expect(opens(await start())).toEqual(["side", false]);
  });

  it("never touches a choice made after the move, the old values too", async () => {
    localStorage.setItem(KEY, JSON.stringify(FROM_125));
    (await start()).getState().set({ peekMode: "center", rightReplaces: true });
    expect(opens(await start())).toEqual(["center", true]);
    expect(opens(await start())).toEqual(["center", true]);
  });

  it("starts a new installation with the new defaults, and keeps what is chosen there", async () => {
    const prefs = await start();
    expect(opens(prefs)).toEqual(["full", false]);
    // Only the version is saved: there was nothing to move.
    expect(saved()).toBeNull();
    expect(localStorage.getItem(VERSION)).toBe("4");
    prefs.getState().set({ peekMode: "center", rightReplaces: true });
    expect(opens(await start())).toEqual(["center", true]);
  });

  it("keeps the status bar for whoever had it, and starts a new window without one", async () => {
    expect((await start()).getState().statusBar).toBe(false);
    // Used before, with nothing ever changed in Settings.
    localStorage.clear();
    localStorage.setItem(VERSION, "1");
    expect((await start()).getState().statusBar).toBe(true);
    (await start()).getState().set({ statusBar: false });
    expect((await start()).getState().statusBar).toBe(false);
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify(FROM_125));
    expect((await start()).getState().statusBar).toBe(true);
  });

  it("knows a window 1.2.5 was used in, though it saved no settings and no version", async () => {
    // What 1.2.5 leaves behind when nothing was ever changed in Settings.
    localStorage.setItem("kasten.layout", JSON.stringify({ layout: null, stack: [], stackOpen: false }));
    localStorage.setItem("kasten.theme", "dark");
    const { statusBar, propsFold } = (await start()).getState();
    expect([statusBar, propsFold]).toEqual([true, "auto"]);
    expect(opens(await start())).toEqual(["full", false]);
  });

  it("folds the properties of a new installation, and leaves them as they were for whoever used the app before", async () => {
    expect((await start()).getState().propsFold).toBe("folded");
    localStorage.clear();
    localStorage.setItem(VERSION, "1");
    expect((await start()).getState().propsFold).toBe("auto");
  });

  it("adds Slides once to the usual views of then, and leaves arranged ones alone", async () => {
    const views = async () => (await start()).getState().navPinned;
    localStorage.setItem(KEY, JSON.stringify({ ...FROM_125, navPinned: ["inbox", "journal", "tasks", "calendar"] }));
    expect(await views()).toEqual(["inbox", "journal", "tasks", "calendar", "slides"]);
    (await start()).getState().set({ navPinned: ["inbox", "journal", "tasks", "calendar"] });
    expect(await views()).toHaveLength(4);
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify({ ...FROM_125, navPinned: ["inbox", "tasks"] }));
    expect(await views()).toEqual(["inbox", "tasks"]);
  });

  it("has one section for pages and projects where the projects stood, folded or off only where both were", async () => {
    const sections = async (saved: object) => {
      localStorage.clear();
      localStorage.setItem(KEY, JSON.stringify({ ...FROM_125, ...saved }));
      const { sidebarSections, sidebarOff, foldedSections } = (await start()).getState();
      return [sidebarSections, sidebarOff, foldedSections];
    };
    expect(await sections({})).toEqual([null, null, []]);
    expect(await sections({ sidebarSections: ["Pages", "Favourites", "Projects", "Folders"], sidebarOff: ["Recent", "Projects"], foldedSections: ["Projects"] })).toEqual([["Favourites", "Pages", "Folders"], ["Recent"], []]);
    expect(await sections({ sidebarOff: ["Projects", "Pages"], foldedSections: ["Pages", "Favourites", "Projects"] })).toEqual([null, ["Pages"], ["Favourites", "Pages"]]);
    // What is folded after that stays.
    localStorage.clear();
    (await start()).getState().set({ foldedSections: ["Pages"] });
    expect((await start()).getState().foldedSections).toEqual(["Pages"]);
  });

  it("starts from the defaults when the saved settings are broken, and leaves a newer version's number alone", async () => {
    localStorage.setItem(KEY, "{broken");
    (await start()).getState().set({ peekMode: "center" });
    expect(opens(await start())).toEqual(["center", false]);
    localStorage.setItem(VERSION, "9");
    expect(opens(await start())).toEqual(["center", false]);
    expect(localStorage.getItem(VERSION)).toBe("9");
  });
});
