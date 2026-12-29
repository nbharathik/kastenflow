import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DeskLists } from "../../lib/vault/desk-types";
import type { VaultClient } from "../../lib/vault/types";
import { followDesk, leaveDesk, openDesk } from "./desk";
import { usePrefs } from "./prefs";
import { NO_LISTS, kept, openVaultWindow } from "./vault-window";

const EMPTY = { favourites: [], projectOrder: [], pinnedProjects: [], pinnedPages: [], tabSets: [] };
const favourites = () => usePrefs.getState().favourites;

/** A vault whose file gives `answer`, and what it was asked. */
function vault(answer: (was: DeskLists, now: DeskLists) => DeskLists | Promise<DeskLists>) {
  const joinDesk = vi.fn(async (was: DeskLists, now: DeskLists) => answer(was, now));
  return { client: { joinDesk } as unknown as VaultClient, joinDesk };
}

beforeEach(() => {
  leaveDesk();
  localStorage.clear();
  usePrefs.setState(NO_LISTS);
});

describe("favourites and pins on several computers", () => {
  it("takes what another computer has, and gives what is here", async () => {
    openVaultWindow("/a", "ONE");
    usePrefs.getState().set({ favourites: ["here"] });
    const { client, joinDesk } = vault((_, now) => ({ ...now, favourites: ["here", "there"] }));
    await openDesk(client, vi.fn());
    expect(joinDesk).toHaveBeenCalledExactlyOnceWith({}, { ...EMPTY, favourites: ["here"] });
    expect(favourites()).toEqual(["here", "there"]);
    expect(kept()?.desk).toEqual({ ...EMPTY, favourites: ["here", "there"] });
  });

  it("gathers clicks into one change", async () => {
    vi.useFakeTimers();
    try {
      openVaultWindow("/b", "TWO");
      const { client, joinDesk } = vault((_, now) => now);
      await openDesk(client, vi.fn());
      joinDesk.mockClear();
      usePrefs.getState().toggleFavourite("a.md");
      usePrefs.getState().toggleFavourite("b.md");
      await vi.advanceTimersByTimeAsync(5000);
      expect(joinDesk).toHaveBeenCalledExactlyOnceWith(EMPTY, { ...EMPTY, favourites: ["a.md", "b.md"] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a click made while the vault answers", async () => {
    openVaultWindow("/c", "THREE");
    let clicked = false;
    const { client, joinDesk } = vault((_, now) => {
      if (!clicked) usePrefs.getState().toggleFavourite("quick.md");
      clicked = true;
      return { ...now, favourites: [...(now.favourites as string[]), "there"] };
    });
    await openDesk(client, vi.fn());
    expect(joinDesk).toHaveBeenLastCalledWith({}, { ...EMPTY, favourites: ["quick.md"] });
    expect(favourites()).toEqual(["quick.md", "there"]);
  });

  it("says once that the vault could not be written, and tries again with the next change", async () => {
    openVaultWindow("/d", "FOUR");
    usePrefs.getState().set({ favourites: ["mine"] });
    let broken = true;
    const { client, joinDesk } = vault((_, now) => {
      if (broken) throw new Error("It could not be read.");
      return now;
    });
    const say = vi.fn();
    await openDesk(client, say);
    await followDesk();
    expect(say).toHaveBeenCalledOnce();
    expect(favourites()).toEqual(["mine"]);
    broken = false;
    await followDesk();
    expect(joinDesk).toHaveBeenLastCalledWith({}, { ...EMPTY, favourites: ["mine"] });
    expect(kept()?.desk).toMatchObject({ favourites: ["mine"] });
  });
});

describe("a vault's record", () => {
  it("goes with a folder that was moved, and is taken over from the folder's own", () => {
    localStorage.setItem("kasten.window:/old", JSON.stringify({ favourites: ["a"] }));
    expect(openVaultWindow("/old", "ID").kept).toMatchObject({ favourites: ["a"] });
    openVaultWindow("/other", "OTHER");
    expect(openVaultWindow("/new", "ID").kept).toMatchObject({ favourites: ["a"] });
    expect(localStorage.getItem("kasten.window:/old")).not.toBeNull();
  });
});
