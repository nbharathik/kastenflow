// When the list behind "/", "@" and "[[" opens, and what is in it.

import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import type { AiAction } from "../types";
import { thingsToAdd, thingsToDo, triggerAt } from "./box-menu";

const at = (text: string) => triggerAt(text, text.length);
const note = (path: string, title: string, modified = 0): NoteMeta => ({ path, title, kind: "page", tags: [], props: {}, modified }) as unknown as NoteMeta;
const rows = (groups: ReturnType<typeof thingsToAdd>) => groups.map((g) => [g.label, ...g.items.map((i) => i.label)]);

describe("what opens the list", () => {
  it("is a / at the start of the box or of a line", () => {
    expect(at("/")).toEqual({ kind: "do", at: 0, query: "" });
    expect(at("/new ch")).toEqual({ kind: "do", at: 0, query: "new ch" });
    expect(at("Hello\n  /out")).toEqual({ kind: "do", at: 8, query: "out" });
    for (const text of ["and / or", "half a thought /", "/usr/bin", "/ "]) expect(at(text)).toBeNull();
  });

  it("is an @ at the start of a word, or [[ anywhere", () => {
    expect(at("Sum up @tr")).toEqual({ kind: "add", at: 7, query: "tr" });
    expect(at("see[[Trip pl")).toEqual({ kind: "add", at: 3, query: "Trip pl" });
    for (const text of ["Mail me@", "Mail me@home", "[[Trip]]", "[[Trip]] is", "@ ", `@${"long ".repeat(10)}`]) expect(at(text)).toBeNull();
  });

  it("looks only at what is before the cursor", () => {
    expect(triggerAt("@trip and more", 5)).toEqual({ kind: "add", at: 0, query: "trip" });
  });
});

describe("what / lists", () => {
  const actions = [{ slug: "outline", title: "Outline", instruction: "Outline it", where: ["chat"] }] as unknown as AiAction[];
  const skills = [{ path: "projects/skills/letter.md", title: "Formal letter", hint: "pages" }];

  it("is actions, skills and the chat's own, filtered by what is typed", () => {
    expect(rows(thingsToDo("", actions, skills, true))).toEqual([["What can be done", "Outline"], ["Skills", "Formal letter"], ["Chat", "New chat", "Clear context"]]);
    expect(rows(thingsToDo("LET", actions, skills, true))).toEqual([["Skills", "Formal letter"]]);
  });

  it("has no skills group without skills, and nothing to clear without chips", () => {
    expect(rows(thingsToDo("", actions, [], false))).toEqual([["What can be done", "Outline"], ["Chat", "New chat"]]);
  });

  it("ends an action's words with a space, so an @ typed next adds a page", () => {
    const text = thingsToDo("outline", actions, [], false)[0]!.items[0]!.choice.text + "@tr";
    expect(triggerAt(text, text.length)).toMatchObject({ kind: "add", query: "tr" });
  });

  it("puts a skill's page on the chat and says to use it", () => {
    expect(thingsToDo("letter", [], skills, true)[0]!.items[0]!.choice).toEqual({ text: "Use the skill “Formal letter”. ", chip: { kind: "note", label: "Formal letter", ref: ["projects/skills/letter.md"] } });
  });
});

describe("what @ lists", () => {
  const now = new Date(2026, 9, 7, 12);
  const trip = note("library/trip.md", "Trip plans", 5);
  const day = note("journal/2026/2026-10-09.md", "2026-10-09", 1);
  const around = { notes: [day, trip], page: trip, open: [trip, day], boards: [{ path: "boards/trip.canvas", title: "Trip board" }], decks: [{ path: "decks/trip.deck", title: "Trip talk" }] };

  it("starts with what is open, the pages changed last and today", () => {
    const groups = thingsToAdd("", around, now);
    expect(groups.map((g) => g.label)).toEqual(["Open now", "Pages", "Dates"]);
    expect(rows(groups)[0]).toEqual(["Open now", "This page", "Open pages"]);
    expect(groups[1]!.items[0]!.key).toBe("note:library/trip.md");
    expect(groups[2]!.items[0]!.label).toMatch(/^Today, /);
  });

  it("finds pages, whiteboards and presentations by name", () => {
    const groups = thingsToAdd("trip", around, now);
    expect(rows(groups)).toEqual([["Pages", "Trip plans"], ["Whiteboards", "Trip board"], ["Presentations", "Trip talk"]]);
    expect(groups.map((g) => g.items[0]!.choice.chip!.kind)).toEqual(["note", "board", "deck"]);
  });

  it("puts a day's words in the text, with its journal page when there is one", () => {
    const friday = thingsToAdd("friday", around, now)[0]!.items[0]!;
    expect(friday.key).toBe("day:2026-10-09");
    expect(friday.choice.text).toContain("2026");
    expect(friday.choice.chip).toMatchObject({ kind: "note", ref: ["journal/2026/2026-10-09.md"] });
    expect(thingsToAdd("tomorrow", around, now)[0]!.items[0]!.choice.chip).toBeUndefined();
  });

  it("lets a sentence be: with a space, only a name that holds all of it matches", () => {
    expect(thingsToAdd("trip board and more", around, now)).toEqual([]);
    expect(rows(thingsToAdd("trip pl", around, now))).toEqual([["Pages", "Trip plans"]]);
  });
});
