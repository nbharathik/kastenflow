import { beforeEach, describe, expect, it } from "vitest";

import { openVaultWindow } from "../workspace/vault-window";
import { forget, MAX_PINNED, moved, pin, pinnedIn, putBack, reloadPins, unpin, usePins } from "./pins";

const EMPTY: { home: string[]; projects: Record<string, string[]> } = { home: [], projects: {} };

describe("pinning collections", () => {
  it("pins to Home or a project in order, once each", () => {
    let pins = pin(EMPTY, { kind: "home" }, "views/a.yaml");
    pins = pin(pins, { kind: "home" }, "views/b.yaml");
    pins = pin(pins, { kind: "home" }, "views/a.yaml");
    pins = pin(pins, { kind: "project", folder: "trip" }, "views/a.yaml");
    expect(pinnedIn(pins, { kind: "home" })).toEqual(["views/a.yaml", "views/b.yaml"]);
    expect(pinnedIn(pins, { kind: "project", folder: "trip" })).toEqual(["views/a.yaml"]);
    expect(pinnedIn(pins, { kind: "project", folder: "other" })).toEqual([]);
  });

  it("holds only so many in one place", () => {
    let pins = EMPTY;
    for (let n = 0; n < MAX_PINNED + 2; n++) pins = pin(pins, { kind: "home" }, `views/c${n}.yaml`);
    expect(pinnedIn(pins, { kind: "home" })).toHaveLength(MAX_PINNED);
  });

  it("unpins, and drops a project that has none left", () => {
    const pins = pin(pin(EMPTY, { kind: "project", folder: "trip" }, "views/a.yaml"), { kind: "home" }, "views/a.yaml");
    const without = unpin(unpin(pins, { kind: "project", folder: "trip" }, "views/a.yaml"), { kind: "home" }, "views/a.yaml");
    expect(without).toEqual({ home: [], projects: {} });
    expect(unpin(pins, { kind: "home" }, "views/zzz.yaml")).toEqual(pins);
  });

  it("follows a rename and forgets a collection that is gone, everywhere", () => {
    let pins = pin(pin(EMPTY, { kind: "home" }, "views/a.yaml"), { kind: "project", folder: "trip" }, "views/a.yaml");
    pins = moved(pins, "views/a.yaml", "views/b.yaml");
    expect(pinnedIn(pins, { kind: "home" })).toEqual(["views/b.yaml"]);
    expect(pinnedIn(pins, { kind: "project", folder: "trip" })).toEqual(["views/b.yaml"]);
    expect(forget(pins, "views/b.yaml")).toEqual({ home: [], projects: {} });
  });
});

describe("a collection back from the trash", () => {
  it("is pinned where it was, under the path it came back as", () => {
    const was = { home: ["a", "b", "c"], projects: { trip: ["b"], study: ["a"] } };
    const now = forget(was, "b");
    expect(putBack(now, was, "b", "b-2")).toEqual({ home: ["a", "b-2", "c"], projects: { trip: ["b-2"], study: ["a"] } });
    // Pinned again meanwhile, or the place has filled up: left as it is.
    expect(putBack(was, was, "b", "b")).toEqual(was);
    const full = { home: ["1", "2", "3", "4", "5", "6"], projects: {} };
    expect(putBack(full, { home: ["b"], projects: {} }, "b", "b")).toEqual(full);
  });
});

describe("the pins in the window's storage", () => {
  beforeEach(() => {
    localStorage.clear();
    openVaultWindow("/notes");
    reloadPins();
  });

  it("are kept and read back", () => {
    usePins.getState().pin({ kind: "home" }, "views/a.yaml");
    usePins.getState().pin({ kind: "project", folder: "trip" }, "views/b.yaml");
    reloadPins();
    expect(usePins.getState().pins).toEqual({ home: ["views/a.yaml"], projects: { trip: ["views/b.yaml"] } });
    usePins.getState().moved("views/a.yaml", "views/c.yaml");
    expect(JSON.parse(localStorage.getItem("kasten.window:/notes")!).collectionPins).toEqual({ home: ["views/c.yaml"], projects: { trip: ["views/b.yaml"] } });
  });

  it("are each vault's own, and start with what all vaults shared before", () => {
    localStorage.setItem("kasten.collection-pins", JSON.stringify({ home: ["views/old.yaml"], projects: {} }));
    openVaultWindow("/work");
    usePins.getState().pin({ kind: "home" }, "views/work.yaml");
    openVaultWindow("/notes");
    expect(usePins.getState().pins.home).toEqual(["views/old.yaml"]);
    usePins.getState().unpin({ kind: "home" }, "views/old.yaml");
    openVaultWindow("/work");
    expect(usePins.getState().pins.home).toEqual(["views/old.yaml", "views/work.yaml"]);
    openVaultWindow("/notes");
    expect(usePins.getState().pins.home).toEqual([]);
  });

  it("start empty when what is stored is not pins", () => {
    for (const bad of ["not json", "null", '{"home": 5, "projects": []}', '{"home": [1], "projects": {"a": "x"}}']) {
      localStorage.setItem("kasten.collection-pins", bad);
      reloadPins();
      expect(usePins.getState().pins).toEqual(EMPTY);
    }
  });
});
