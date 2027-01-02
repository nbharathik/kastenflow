import { describe, expect, it } from "vitest";

import { addDays } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { another, chooseFor, comesBack, current, openedSince, readEarlier, shownNow, yearsAgo } from "./from-earlier";

const TODAY = "2026-10-15";

const page = (name: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path: `library/${name}.md`,
  id: null,
  title: name,
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: new Date(2025, 2, 3).getTime(),
  created: "2025-03-03",
  updated: "2025-03-03",
  excerpt: "Some words about it.",
  words: 120,
  props: {},
  locked: false,
  ...over,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => page(`p${i}`));

describe("yearsAgo", () => {
  it("counts the years when today is the day", () => {
    expect(yearsAgo("2023-10-15", TODAY)).toBe(3);
    for (const day of [TODAY, "2025-10-14", "2027-10-15"]) expect(yearsAgo(day, TODAY)).toBeNull();
  });

  it("puts 29 February on the 28th in a year without one", () => {
    expect(yearsAgo("2024-02-29", "2026-02-28")).toBe(2);
    expect(yearsAgo("2024-02-29", "2026-03-01")).toBeNull();
    expect(yearsAgo("2024-02-29", "2028-02-28")).toBeNull();
    expect(yearsAgo("2024-02-29", "2028-02-29")).toBe(4);
  });
});

describe("chooseFor", () => {
  it("takes this day of past years first, the nearest year first, then what was left alone", () => {
    const journal = page("day", { path: "journal/2023/2023-10-15.md", title: "2023-10-15", kind: "journal", created: null });
    const notes = [page("old"), page("two", { created: "2024-10-15T09:00:00+02:00", updated: "2026-10-14" }), journal];
    expect(chooseFor(TODAY, notes, [], null).keys).toEqual(["library/two.md", journal.path, "library/old.md"]);
  });

  it("leaves out what was touched in the last month, and a journal day of any other date", () => {
    const notes = [page("fresh", { updated: "2026-09-16" }), page("month", { updated: "2026-09-15" }), page("day", { path: "journal/2025/2025-03-03.md", kind: "journal", title: "2025-03-03" })];
    expect(chooseFor(TODAY, notes, [], null).keys).toEqual(["library/month.md"]);
  });

  it("puts highlights and pages with some words before near-empty ones", () => {
    const notes = [page("a-thin", { words: 3 }), page("highlight", { kind: "highlight", words: 6 }), page("full")];
    const { keys } = chooseFor(TODAY, notes, [], null);
    expect(keys[2]).toBe("library/a-thin.md");
  });

  it("is the same for a day in whatever order the notes come, and differs between days", () => {
    const notes = many(40);
    const first = chooseFor(TODAY, notes, [], null);
    expect(chooseFor(TODAY, [...notes].reverse(), [], null).keys).toEqual(first.keys);
    const picks = Array.from({ length: 10 }, (_, i) => chooseFor(addDays(TODAY, i), notes, [], null).at);
    expect(new Set(picks).size).toBeGreaterThan(5);
  });

  it("does not bring back what it showed in the last two weeks", () => {
    const notes = many(3);
    let held = chooseFor(TODAY, notes, [], null);
    const seen = [held.at];
    for (let i = 1; i < 14; i++) {
      held = chooseFor(addDays(TODAY, i), notes, [], held);
      seen.push(held.at);
    }
    expect(new Set(seen.slice(0, 3)).size).toBe(3);
    expect(seen.slice(3).every((k) => k === null)).toBe(true);
    expect(chooseFor(addDays(TODAY, 14), notes, [], held).at).toBe(seen[0]);
  });

  it("leaves out a page opened since the last day, not one opened long ago", () => {
    const notes = [page("a"), page("b"), page("c")];
    const last = { day: addDays(TODAY, -1), keys: [], at: null, shown: {}, recent: ["library/b.md", "library/c.md"] };
    expect(chooseFor(TODAY, notes, ["library/a.md", "library/b.md", "library/c.md"], last).keys.sort()).toEqual(["library/b.md", "library/c.md"]);
    // With nothing to compare with, all of them may be today's.
    expect(chooseFor(TODAY, notes, ["library/a.md", "library/b.md"], null).keys).toEqual(["library/c.md"]);
  });
});

describe("comesBack", () => {
  it("never takes Home", () => {
    const notes = [page("home", { props: { home: true } }), page("a")];
    expect(notes.filter((n) => comesBack(notes, n)).map((n) => n.title)).toEqual(["a"]);
  });

  it("never takes templates, chats, projects, blank pages, finished tasks or an archived project's pages", () => {
    const archived = page("_project", { path: "projects/old/_project.md", kind: "project", project: "old", props: { archived: true } });
    const live = page("_project", { path: "projects/new/_project.md", kind: "project", project: "new" });
    const inside = page("in", { path: "projects/old/pages/in.md", project: "old" });
    const beside = page("on", { path: "projects/new/pages/on.md", project: "new" });
    const done = page("done", { tags: ["Task"], props: { status: "Done" } });
    const open = page("open", { tags: ["task"], props: { status: "To do" } });
    const book = page("book", { tags: ["book"], props: { status: "Finished" } });
    const notes = [archived, live, inside, beside, done, open, book, page("t", { path: "templates/t.md", kind: "template" }), page("chat", { kind: "chat" }), page("blank", { words: 0, excerpt: "" })];
    expect(notes.filter((n) => comesBack(notes, n))).toEqual([beside, open, book]);
  });
});

describe("a project's page", () => {
  it("comes back once its home is off: then it is a page to read", () => {
    const own = page("_project", { path: "projects/trip/_project.md", kind: "project", project: "trip", props: { home: false } });
    expect(comesBack([own], own)).toBe(true);
  });
});

describe("the day's choice", () => {
  it("goes round with Another, past what was opened or trashed meanwhile", () => {
    const notes = many(3);
    const held = chooseFor(TODAY, notes, [], null);
    const at = (i: number) => notes.find((n) => n.path === held.keys[i])!;
    expect(current(held, notes, [])).toBe(at(0));
    expect(another(held, notes, [])).toBe(at(1));
    expect(another(held, notes, [at(1).path])).toBe(at(2));
    expect(another(shownNow(held, held.keys[2]!), notes, [])).toBe(at(0));
    // The one shown stays when it is opened, and gives way when it is gone.
    expect(current(held, notes, [at(0).path])).toBe(at(0));
    expect(current(held, notes.filter((n) => n !== at(0)), [])).toBe(at(1));
    expect(another(held, [at(0)], [])).toBeNull();
  });

  it("knows what was opened by what moved to the front", () => {
    expect([...openedSince(["c", "a", "b"], ["a", "b", "c"])]).toEqual(["c"]);
    expect([...openedSince(["a", "b"], ["a", "b"])]).toEqual(["a"]);
    expect([...openedSince([], ["a"])]).toEqual([]);
  });

  it("reads only what is sound of what was stored", () => {
    expect(readEarlier({ day: "soon" })).toBeNull();
    expect(readEarlier(null)).toBeNull();
    expect(readEarlier({ day: TODAY, keys: ["a", 1], shown: { a: TODAY, b: 2 } })).toEqual({ day: TODAY, keys: ["a"], at: null, shown: { a: TODAY }, recent: [] });
  });
});
