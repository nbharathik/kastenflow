// The small parts of the Slides home: how the cards lie, what is remembered in the window, and the project filter.

import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo } from "../../lib/vault/types";
import { HOME_SORTS, inProject, projectKeys, readHomeSort, readView, writeView } from "./home-prefs";
import { linesOf, shelfOf } from "./shelf";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const deck = (path: string, project: string | null): DeckInfo => ({ path, title: path, project, slides: 1, modified: 1, size: 1, problem: null });

describe("the shelf", () => {
  it("fits as many cards in a line as there is room for, and at least one", () => {
    expect(shelfOf(1120).columns).toBe(4);
    expect(shelfOf(700).columns).toBe(3);
    expect(shelfOf(459).columns).toBe(1);
    expect(shelfOf(120).columns).toBe(1);
    expect(shelfOf(0).columns).toBe(1);
  });

  it("knows a line's height from the width alone: the picture is 16:9", () => {
    const { columns, picture, line } = shelfOf(1120);
    const card = (1120 - 20 * (columns - 1)) / columns;
    expect(picture).toBe(Math.round((card * 9) / 16));
    expect(line).toBeGreaterThan(picture + 40);
  });

  it("puts the decks in lines, the last one as long as it is", () => {
    expect(linesOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(linesOf([], 3)).toEqual([]);
  });
});

describe("what the home remembers", () => {
  it("is a grid until a list was chosen, and keeps the choice", () => {
    expect(readView()).toBe("grid");
    writeView("list");
    expect(readView()).toBe("list");
    writeView("grid");
    expect(readView()).toBe("grid");
  });

  it("goes on without storage: the grid, and nothing thrown", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readView()).toBe("grid");
    expect(() => writeView("list")).not.toThrow();
    expect(readHomeSort()).toBe("recent");
  });

  it("reads an order that grouped by project as the newest first", () => {
    localStorage.setItem("kasten.slides.sort", "project");
    expect(readHomeSort()).toBe("recent");
    localStorage.setItem("kasten.slides.sort", "name");
    expect(readHomeSort()).toBe("name");
    expect(HOME_SORTS.map((sort) => sort.value)).toEqual(["recent", "name"]);
  });
});

describe("the project filter", () => {
  const list = [deck("a", "trip"), deck("b", null), deck("c", "trip"), deck("d", "work")];

  it("lists the projects that hold a deck, once each", () => {
    expect(projectKeys(list)).toEqual(["trip", "work"]);
    expect(projectKeys([deck("b", null)])).toEqual([]);
  });

  it("keeps the decks of one project, the loose ones, or all", () => {
    expect(inProject(list, "trip").map((d) => d.path)).toEqual(["a", "c"]);
    expect(inProject(list, "").map((d) => d.path)).toEqual(["b"]);
    expect(inProject(list, null)).toHaveLength(4);
  });
});
