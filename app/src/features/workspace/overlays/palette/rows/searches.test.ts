// The searches run lately: the last five, for each vault its own.

import { beforeEach, describe, expect, it, vi } from "vitest";

const OLD = "kasten.palette.searches";

/** The two files as a window that has just started has them. */
async function start() {
  vi.resetModules();
  return { ...(await import("./searches")), ...(await import("../../../vault-window")) };
}

beforeEach(() => localStorage.clear());

describe("recent searches", () => {
  it("keeps the last five, newest first, once each", async () => {
    const { keepSearch, recentSearches, openVaultWindow } = await start();
    openVaultWindow("/home");
    for (const q of ["one", "two", "three", "two", "four", "five", "six", "  "]) keepSearch(q);
    expect(recentSearches()).toEqual(["six", "five", "four", "two", "three"]);
  });

  it("gives those all vaults shared to the first that asks, and leaves them where they were", async () => {
    localStorage.setItem(OLD, JSON.stringify(["kiln", "glaze"]));
    // This vault has a record from before searches were in it.
    localStorage.setItem("kasten.window:/home", JSON.stringify({ favourites: ["library/a.md"] }));
    const { keepSearch, recentSearches, openVaultWindow, kept } = await start();
    openVaultWindow("/home");
    expect(recentSearches()).toEqual(["kiln", "glaze"]);
    keepSearch("cone six");
    openVaultWindow("/work");
    expect(recentSearches()).toEqual([]);
    keepSearch("invoice");
    openVaultWindow("/home");
    expect(recentSearches()).toEqual(["cone six", "kiln", "glaze"]);
    expect(kept()?.favourites).toEqual(["library/a.md"]);
    expect(JSON.parse(localStorage.getItem(OLD)!)).toEqual(["kiln", "glaze"]);
  });

  it("reads nothing out of a broken list", async () => {
    localStorage.setItem(OLD, "{broken");
    expect((await start()).recentSearches()).toEqual([]);
  });
});
