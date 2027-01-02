import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { HOME_DEFAULT, HOME_SECTIONS, homeSections, homeZones, inColumns, inZone, savedHome } from "./sections";

describe("Home's sections", () => {
  it("are each named once, with a place in the main column or the slim one", () => {
    expect(new Set(HOME_SECTIONS.map((d) => d.id)).size).toBe(HOME_SECTIONS.length);
    for (const def of HOME_SECTIONS) {
      expect(def.label.length).toBeGreaterThan(0);
      expect(def.hint.length).toBeGreaterThan(0);
      expect(["main", "side"]).toContain(def.zone);
    }
  });

  it("stand in their own order at every width: no style sheet moves them", () => {
    for (const sheet of ["home.css", "cards.css"]) expect(readFileSync(`src/features/home/${sheet}`, "utf8")).not.toMatch(/^\s*order:/m);
  });

  it("show what needs you, today, what you were on, the projects and a page from earlier until the person changes it", () => {
    expect(homeSections(null)).toEqual(["needs", "schedule", "goon", "projects", "earlier"]);
    expect(homeSections(null)).toEqual([...HOME_DEFAULT]);
    // Everything else is there to turn on, and off by default.
    for (const id of ["pinned", "week", "figures", "favourites", "recent", "dates", "todo", "journal", "pages", "inbox", "boards", "decks"] as const) {
      expect(HOME_SECTIONS.some((d) => d.id === id)).toBe(true);
      expect(HOME_DEFAULT).not.toContain(id);
    }
  });

  it("carry a layout over exactly as it was saved: nothing new comes into it", () => {
    for (const saved of [["favourites", "recent", "schedule", "todo", "inbox"], ["inbox", "journal", "recent"], []]) expect(homeSections(saved)).toEqual(saved);
  });

  it("drop the old quick-action row and capture box, which the top of Home replaces, from a saved choice", () => {
    expect(homeSections(["actions", "capture", "recent", "todo", "journal"])).toEqual(["recent", "todo", "journal"]);
    expect(homeSections(["nope"])).toEqual([]);
  });

  it("split into the two columns, each in the person's order", () => {
    const saved = ["inbox", "recent", "journal", "week", "todo", "favourites"];
    const list = homeSections(saved);
    expect(inZone(list, "main", homeZones(saved), true)).toEqual(["recent", "week", "favourites"]);
    expect(inZone(list, "side", homeZones(saved), true)).toEqual(["inbox", "journal", "todo"]);
  });

  it("have what you were on in front of the wide column, as long as the order is not the person's own", () => {
    expect(inZone(HOME_DEFAULT, "main", homeZones(null), false)).toEqual(["goon", "schedule"]);
    expect(inZone(HOME_DEFAULT, "main", homeZones(null), true)).toEqual(["schedule", "goon"]);
    expect(inZone(HOME_DEFAULT, "side", homeZones(null), false)).toEqual(["needs", "projects", "earlier"]);
  });

  it("share out the wide column over two where there is room, the first at the left and the second at the right", () => {
    expect(inColumns(["recent", "schedule", "week"], true)).toEqual([["recent", "week"], ["schedule"]]);
    expect(inColumns(["recent", "schedule", "week"], false)).toEqual([["recent", "schedule", "week"], []]);
  });

  it("can stand in the other column, which is saved in words an earlier version passes over", () => {
    const saved = savedHome(["goon", "projects"], new Map(homeZones(null)).set("projects", "main"));
    expect(saved).toEqual(["goon", "projects", "main:projects"]);
    expect(homeSections(saved)).toEqual(["goon", "projects"]);
    expect(homeZones(saved).get("projects")).toBe("main");
    expect(savedHome([...HOME_DEFAULT], homeZones(null))).toBeNull();
  });
});
