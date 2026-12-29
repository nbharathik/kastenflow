import { beforeEach, describe, expect, it } from "vitest";

import { DEFAULT_HUB, readSaved, useHubPrefs } from "./hub-prefs";

const stored = () => JSON.parse(localStorage.getItem("kasten.projects-hub") ?? "null") as Record<string, unknown> | null;

beforeEach(() => {
  localStorage.clear();
  useHubPrefs.setState({ vault: "", prefs: DEFAULT_HUB });
});

describe("what the hub remembers", () => {
  it("starts as a list in the person's own order, showing every status", () => {
    expect(DEFAULT_HUB).toMatchObject({ way: "list", status: "all", columns: ["progress", "deadline", "last"], calm: false });
    expect(DEFAULT_HUB.ways.list).toEqual({ group: "status", sort: "manual" });
  });

  it("reads only what is valid from what was stored", () => {
    const mine = { ...DEFAULT_HUB, way: "timeline", status: "paused", columns: ["last"], ways: { ...DEFAULT_HUB.ways, cards: { group: "tag", sort: "name" } } };
    expect(readSaved(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
    expect(readSaved({ way: "table", sort: "random", status: 3, ways: { list: { group: "owner", sort: 1 } }, columns: "all", folded: 7, calm: "yes" })).toEqual(DEFAULT_HUB);
    expect(readSaved({ columns: ["last", "size", "progress"], folded: ["group:done", 4] })).toMatchObject({ columns: ["progress", "last"], folded: ["group:done"] });
    expect(readSaved(null)).toEqual(DEFAULT_HUB);
    expect(readSaved("list")).toEqual(DEFAULT_HUB);
  });

  it("reads on what an older window stored, and writes what one reads", () => {
    expect(readSaved({ layout: "gallery", sort: "name", status: "paused" })).toMatchObject({ way: "cards", status: "paused", ways: { cards: { sort: "name" }, list: { sort: "name" } } });
    expect(readSaved({ layout: "list", sort: "recent" })).toMatchObject({ way: "list", ways: { list: { sort: "recent" } } });
    useHubPrefs.getState().open("/notes/work");
    useHubPrefs.getState().set({ way: "cards", status: "done" });
    useHubPrefs.getState().setWay({ sort: "overdue" });
    expect(stored()!["/notes/work"]).toMatchObject({ layout: "gallery", sort: "overdue", status: "done" });
  });

  it("keeps the grouping and the order of each way apart", () => {
    useHubPrefs.getState().open("/notes/work");
    useHubPrefs.getState().setWay({ group: "tag", sort: "name" });
    useHubPrefs.getState().set({ way: "cards" });
    useHubPrefs.getState().setWay({ sort: "recent" });
    expect(useHubPrefs.getState().prefs.ways).toMatchObject({ list: { group: "tag", sort: "name" }, cards: { group: "none", sort: "recent" }, board: { sort: "manual" } });
  });

  it("keeps a choice for each vault apart", () => {
    useHubPrefs.getState().open("/notes/work");
    useHubPrefs.getState().set({ way: "cards" });
    useHubPrefs.getState().setWay({ sort: "recent" });
    useHubPrefs.getState().open("/notes/home");
    expect(useHubPrefs.getState().prefs).toEqual(DEFAULT_HUB);
    useHubPrefs.getState().set({ status: "active" });
    useHubPrefs.getState().open("/notes/work");
    expect(useHubPrefs.getState().prefs).toMatchObject({ way: "cards", ways: { cards: { sort: "recent" } }, status: "all" });
    expect(Object.keys(stored()!).sort()).toEqual(["/notes/home", "/notes/work"]);
  });

  it("is read again after a reload", () => {
    useHubPrefs.getState().open("/notes/work");
    useHubPrefs.getState().set({ way: "board" });
    useHubPrefs.setState({ vault: "", prefs: DEFAULT_HUB });
    useHubPrefs.getState().open("/notes/work");
    expect(useHubPrefs.getState().prefs.way).toBe("board");
  });

  it("carries on when storage is full or blocked", () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("full");
    };
    try {
      useHubPrefs.getState().open("/notes/work");
      useHubPrefs.getState().set({ way: "board" });
      expect(useHubPrefs.getState().prefs.way).toBe("board");
    } finally {
      Storage.prototype.setItem = real;
    }
  });
});
