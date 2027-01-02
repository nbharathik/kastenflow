// What Recent is narrowed to and when things were opened: for each vault its
// own, and along with what moves.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { followOpened, openedAt, openedNow, useOpenedAt } from "../workspace/opened-at";
import { openVaultWindow } from "../workspace/vault-window";
import { forgetWorked, workedOn } from "../workspace/worked";
import { chooseRecent, followChoice, NO_CHOICE, recentChoice, turned, useRecentChoice } from "./recent-choice";

beforeEach(() => {
  localStorage.clear();
  forgetWorked();
  useRecentChoice.setState({ ...NO_CHOICE, of: undefined });
  useOpenedAt.setState({ at: {}, of: undefined });
});

describe("what Recent is narrowed to", () => {
  it("is each vault's own, and comes back with it", () => {
    openVaultWindow("/one", "one");
    chooseRecent({ kinds: ["deck"], out: ["library/a.md"] });
    openVaultWindow("/two", "two");
    expect(recentChoice()).toMatchObject(NO_CHOICE);
    chooseRecent({ tags: ["work"], mine: true });
    openVaultWindow("/one", "one");
    expect(recentChoice()).toMatchObject({ kinds: ["deck"], tags: [], mine: false, out: ["library/a.md"] });
    useRecentChoice.setState({ of: undefined });
    expect(recentChoice()).toMatchObject({ kinds: ["deck"], out: ["library/a.md"] });
  });

  it("follows what it leaves out when that moves", () => {
    openVaultWindow("/three", "three");
    chooseRecent({ out: ["library/a.md", "library/b.md"] });
    followChoice(new Map([["library/a.md", "projects/trip/pages/a.md"]]));
    expect(recentChoice().out).toEqual(["projects/trip/pages/a.md", "library/b.md"]);
  });

  it("turns one on and off again", () => {
    expect(turned(["a"], "b")).toEqual(["a", "b"]);
    expect(turned(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("when things were opened", () => {
  it("is kept with the vault's window, and follows what moves", () => {
    openVaultWindow("/four", "four");
    openedNow("library/a.md", 10);
    openedNow("library/b.md", 20);
    openedNow("library/a.md", 30);
    followOpened(new Map([["library/b.md", "library/c.md"]]));
    expect(openedAt()).toEqual({ "library/a.md": 30, "library/c.md": 20 });
    openVaultWindow("/five", "five");
    expect(openedAt()).toEqual({});
    openVaultWindow("/four", "four");
    expect(openedAt()).toEqual({ "library/a.md": 30, "library/c.md": 20 });
  });

  it("is that of the later one when two become one", () => {
    openVaultWindow("/six", "six");
    openedNow("library/a.md", 30);
    openedNow("library/b.md", 20);
    followOpened(new Map([["library/b.md", "library/a.md"]]));
    expect(openedAt()).toEqual({ "library/a.md": 30 });
  });

  it("starts with what was worked on, where an earlier version kept no times, and remembers a hundred", () => {
    openVaultWindow("/seven", "seven");
    vi.spyOn(Date, "now").mockReturnValue(5);
    workedOn("library/old.md", "wrote");
    vi.restoreAllMocks();
    expect(openedAt()).toEqual({ "library/old.md": 5 });
    for (let i = 0; i < 120; i++) openedNow(`library/${i}.md`, 100 + i);
    expect(Object.keys(openedAt())).toHaveLength(100);
    expect(openedAt()["library/119.md"]).toBe(219);
    expect(openedAt()["library/old.md"]).toBeUndefined();
  });
});
