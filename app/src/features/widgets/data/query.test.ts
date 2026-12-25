import { describe, expect, it } from "vitest";

import type { NoteMeta, TaskRow } from "../../../lib/vault/types";
import { read } from "../model/read";
import { missing, nothing, pagesFor, questionOf, tasksFor, testOf, type Here } from "./query";

// A Wednesday.
const TODAY = "2026-12-16";

const note = (path: string, more: Partial<NoteMeta> = {}): NoteMeta => ({
  path, id: path, title: path.split("/").at(-1)!.replace(/\.md$/, ""), kind: "page", icon: null, cover: null, parent: null,
  project: /^projects\/([^/]+)\//.exec(path)?.[1] ?? null, tags: [], modified: Date.UTC(2026, 11, 1, 12), created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...more,
});
const NOTES = [
  note("projects/trip/_project.md", { title: "Trip to Rome", kind: "project" }),
  note("projects/trip/pages/plan.md", { title: "Plan", tags: ["Travel/Italy"], updated: "2026-12-15T09:00:00+01:00", props: { Status: "Doing", cost: 120, read: true } }),
  note("library/book.md", { title: "Book", tags: ["travel"], updated: "2026-12-01", props: { Status: "Done", cost: 80, due: "2026-12-18" } }),
  note("library/loose.md", { title: "Loose", tags: ["traveller"], updated: "2026-11-02" }),
  note("templates/paper.md", { title: "Paper", kind: "template", tags: ["travel"], updated: TODAY }),
];
const task = (path: string, text: string, due: string | null, done = false): TaskRow => ({ path, title: "", icon: null, line: 0, done, text, due });
const TASKS = [
  task("library/book.md", "none", null),
  task("projects/trip/pages/plan.md", "sunday", "2026-12-20"),
  task("projects/trip/pages/plan.md", "monday", "2026-12-14"),
  task("projects/trip/pages/plan.md", "next week", "2026-12-21"),
  task("library/book.md", "was late", "2026-12-10", true),
  task("library/loose.md", "today", TODAY),
  task("templates/paper.md", "in a template", TODAY),
  task(".trash/old.md", "in the trash", TODAY),
];

const HERE: Here = { path: "projects/trip/pages/plan.md", project: "trip", title: "Plan" };
const ask = (lines: string, here = HERE) => questionOf(read(`list\n${lines}`).part!, here);
const tasks = (lines: string, weekStart = 1, here = HERE) => tasksFor(ask(lines, here), TASKS, NOTES, TODAY, weekStart).map((t) => t.text);
const pages = (lines: string) => pagesFor(ask(`show: pages\n${lines}`), NOTES, TODAY).map((n) => n.title);

describe("the to-dos that fit", () => {
  it("go by their day, and the week by where it starts", () => {
    expect(tasks("when: this week")).toEqual(["monday", "today", "sunday"]);
    expect(tasks("when: this week", 0)).toEqual(["monday", "today"]);
    expect(tasks("when: overdue\nstate: all")).toEqual(["monday"]);
    expect(tasks("when: no day")).toEqual(["none"]);
    expect(tasks("state: done")).toEqual(["was late"]);
  });

  it("never come from a template or the trash", () => {
    expect(tasks("when: today")).toEqual(["today"]);
  });

  it("go by project: its folder, its title, or this page's own", () => {
    const own = ["monday", "sunday", "next week"];
    for (const name of ["trip", "TRIP TO ROME", "this"]) expect(tasks(`project: ${name}`)).toEqual(own);
    const loose = { path: "library/loose.md", project: null, title: "Loose" };
    expect(tasks("project: this", 1, loose)).toEqual([]);
    expect(missing(ask("project: this", loose), NOTES)).toBe("This page is in no project");
    expect(missing(ask("project: Mars"), NOTES)).toBe("There is no project called “Mars”");
  });

  it("go by page and by the tags of their page", () => {
    expect(tasks("page: book")).toEqual(["none"]);
    expect(tasks("page: this\nwhen: overdue")).toEqual(["monday"]);
    expect(tasks("tag: #travel")).toEqual(["monday", "sunday", "next week", "none"]);
  });

  it("go up or down, those without a day last", () => {
    expect(tasks("sort: day\norder: down").at(-1)).toBe("none");
    expect(tasks("sort: title\norder: down")[0]).toBe("today");
    expect(tasks("sort: cost\ntag: travel")[0]).toBe("none");
  });
});

describe("the pages that fit", () => {
  it("go by the day they last changed, the newest first, without templates", () => {
    expect(pages("when: this week")).toEqual(["Plan"]);
    expect(pages("when: last 30 days")).toEqual(["Plan", "Trip to Rome", "Book"]);
    expect(pages("tag: travel")).toEqual(["Plan", "Book"]);
    expect(pages("project: trip")).toEqual(["Plan"]);
  });

  it("go by properties, whatever the capitals", () => {
    expect(pages("where: status = doing")).toEqual(["Plan"]);
    expect(pages("where: status != doing\ntag: travel")).toEqual(["Book"]);
    expect(pages("where: status =")).toEqual(["Trip to Rome", "Loose"]);
    expect(pages("where: status !=")).toEqual(["Plan", "Book"]);
    expect(pages("where: cost > 80")).toEqual(["Plan"]);
    expect(pages("where: cost >= 80\nwhere: cost < 100")).toEqual(["Book"]);
    expect(pages("where: due <= 2026-12-18")).toEqual(["Book"]);
    expect(pages("where: due < 2026-12-18")).toEqual([]);
    expect(pages("where: due = this week")).toEqual(["Book"]);
    expect(pages("where: read = yes")).toEqual(["Plan"]);
    expect(pages("where: read = no\ntag: travel")).toEqual(["Book"]);
  });

  it("say what is wrong with a line that is no test", () => {
    expect(testOf("status")).toBeNull();
    expect(missing(ask("where: status"), NOTES)).toContain("“status” is no test");
    expect(pages("where: status")).toEqual([]);
  });
});

it("says in one line what was not found", () => {
  expect(nothing(ask("when: this week"))).toBe("Nothing due this week");
  expect(nothing(ask("when: next 7 days"))).toBe("Nothing due in the next 7 days");
  expect(nothing(ask("when: overdue"))).toBe("Nothing overdue");
  expect(nothing(ask("show: pages\nwhen: last 7 days"))).toBe("No pages changed in the last 7 days");
});
