import { describe, expect, it } from "vitest";

import { longDay } from "../../lib/dates";
import type { NoteMeta, TaskRow } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { addToOf } from "./add";
import { entriesOf, statusOf, type TaskEntry } from "./entries";
import { ALL_TASKS, filterTasks as filterBy, groupTasks, LATE, placesOf, readDue, readSaved, toSave, whereOf, type TaskFilter, type TaskTab } from "./filters";
import { groupsIn } from "./group-window";

const TODAY = "2026-09-25";
const row = (path: string, text: string, due: string | null = null, done = false): TaskRow => ({ path, title: path.split("/").pop()!.replace(".md", ""), icon: null, line: 0, done, text, due });
const ROWS = [
  row("projects/trip/pages/plan.md", "Book flights", "2026-09-20"),
  row("projects/trip/pages/plan.md", "Pack", TODAY),
  row("projects/study/_project.md", "Draft intro", "2026-09-30"),
  row("journal/2026/2026-09-24.md", "Call the venue", null),
  row("library/misc.md", "Old thing", "2026-09-01", true),
  row("library/misc.md", "Someday", "2026-12-01"),
];
const ENTRIES = entriesOf(ROWS, []);
const titles = (entries: TaskEntry[]) => entries.map((entry) => entry.name);
const filterTasks = (entries: TaskEntry[], filter: TaskFilter, today: string, weekStart?: number, tab: TaskTab = "all") => filterBy(entries, tab, filter, today, weekStart);
const title = (folder: string) => ({ trip: "Seaside trip", study: "Note-taking study" })[folder] ?? folder;

describe("task filters", () => {
  it("knows where a to-do lives", () => {
    expect(whereOf("projects/trip/pages/plan.md")).toBe("project:trip");
    expect(whereOf("journal/2026/2026-09-24.md")).toBe("journal");
    expect(whereOf("library/misc.md")).toBe("other");
  });

  it("filters by status, day, place and words", () => {
    expect(titles(filterTasks(ENTRIES, ALL_TASKS, TODAY))).toEqual(["Book flights", "Pack", "Draft intro", "Call the venue", "Someday"]);
    expect(titles(filterTasks(ENTRIES, ALL_TASKS, TODAY, 1, "done"))).toEqual(["Old thing"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "overdue" }, TODAY))).toEqual(["Book flights"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "today" }, TODAY))).toEqual(["Pack"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "next-7-days" }, TODAY))).toEqual(["Pack", "Draft intro"]);
    // 25 September 2026 is a Friday; the week ends on Sunday, or on Saturday.
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "this-week" }, TODAY))).toEqual(["Pack"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "this-week" }, TODAY, 0))).toEqual(["Book flights", "Pack"]);
    expect([readDue("week"), readDue("overdue"), readDue("some day")]).toEqual(["next-7-days", "overdue", "any"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, due: "none" }, TODAY))).toEqual(["Call the venue"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, where: "project:trip" }, TODAY))).toEqual(["Book flights", "Pack"]);
    expect(titles(filterTasks(ENTRIES, { ...ALL_TASKS, status: "all", text: "misc" }, TODAY))).toEqual(["Old thing", "Someday"]);
  });

  it("names a journal day's group by its date in words, as the journal does", () => {
    const [day] = groupTasks(entriesOf([row("journal/2026/2026-09-24.md", "Call the venue")], []), "page", TODAY, title);
    expect(day).toMatchObject({ label: longDay("2026-09-24"), icon: lineIcon("journal") });
  });

  it("groups by project, then the journal and other pages, and by day", () => {
    const open = filterTasks(ENTRIES, ALL_TASKS, TODAY);
    expect(groupTasks(open, "project", TODAY, title).map((g) => [g.icon, g.label, g.items.length])).toEqual([
      ["icon:folder", "Note-taking study", 1],
      ["icon:folder", "Seaside trip", 2],
      ["icon:journal", "Journal", 1],
      ["icon:page", "Other pages", 1],
    ]);
    expect(groupTasks(open, "day", TODAY, title).map((g) => g.label)).toEqual(["Overdue", "Today", "Wednesday, 30 September 2026", "Tuesday, 1 December 2026", "No day"].map((l, i) => (i === 2 || i === 3 ? expect.any(String) : l)));
    expect(placesOf([{ folder: "study", title: "Note-taking study" }, { folder: "trip", title: "Seaside trip" }]).map((p) => p.label)).toEqual(["Everywhere", "Note-taking study", "Seaside trip", "Journal", "Other pages"]);
    // Names sort naturally: Project 2 before Project 10.
    expect(placesOf([{ folder: "a", title: "Project 10" }, { folder: "b", title: "Project 2" }]).map((p) => p.label).slice(1, 3)).toEqual(["Project 2", "Project 10"]);
  });

  it("gives each tab its own tasks", () => {
    const of = (tab: TaskTab) => titles(filterTasks(ENTRIES, ALL_TASKS, TODAY, 1, tab));
    expect(of("today")).toEqual(["Book flights", "Pack"]);
    expect(of("upcoming")).toEqual(["Draft intro", "Someday"]);
    expect(of("done")).toEqual(["Old thing"]);
  });

  it("lists task pages with the to-dos, and keeps an entry that did not change", () => {
    const page = { path: "library/garden.md", title: "Weed the garden", kind: "page", tags: ["Task"], props: { status: "In progress", due: TODAY } } as unknown as NoteMeta;
    const first = entriesOf(ROWS, [page]);
    expect(first.at(-1)).toMatchObject({ name: "Weed the garden", status: "doing", due: TODAY, done: false, row: null });
    const again = entriesOf(ROWS.map((r) => ({ ...r })), [page], new Map(first.map((entry) => [entry.id, entry])));
    expect(again[0]).toBe(first[0]);
    // One whose line moved is another: a tick is meant for the line it stands on.
    expect(entriesOf([{ ...ROWS[0]!, line: 3 }], [], new Map(first.map((entry) => [entry.id, entry])))[0]).not.toBe(first[0]);
    expect(["Done", "Cancelled", "Backlog", "Whatever", undefined].map(statusOf)).toEqual(["done", "dropped", "someday", "todo", "todo"]);
  });

  it("adds to the page, the project or the day of a group, and nothing to what is late or done", () => {
    const groups = groupTasks(filterTasks(ENTRIES, ALL_TASKS, TODAY), "day", TODAY, title);
    expect(groups.map((g) => addToOf(g, "all", []))).toEqual([null, { day: TODAY }, { day: "2026-09-30" }, { day: "2026-12-01" }, { day: undefined }]);
    expect(groups[0]!.key).toBe(LATE);
    expect(addToOf({ key: "0", project: "trip" }, "all", [])).toMatchObject({ project: "trip" });
    expect(addToOf({ key: "0doing", status: "doing" }, "project:trip", ["Todo", "Doing"])).toEqual({ project: "trip", status: "Doing" });
    expect(addToOf({ key: "3done", status: "done" }, "all", [])).toBeNull();
  });

  it("reads how the view was left by the version before, and writes what that one reads", () => {
    expect(readSaved({})).toEqual({ tab: "all", by: "day", board: false, filter: ALL_TASKS });
    expect(readSaved({ mode: "board", by: "page", filter: { status: "all", due: "week", where: "journal" } })).toEqual({ tab: "all", by: "page", board: true, filter: { status: "all", due: "next-7-days", where: "journal", text: "" } });
    expect(readSaved({ by: "project", filter: { status: "done" } })).toMatchObject({ tab: "done", by: "project" });
    expect(toSave(readSaved({ tab: "done", by: "project" }))).toMatchObject({ mode: "list", by: "project", filter: { status: "done" } });
  });

  it("draws the groups that reach into the view", () => {
    const starts = [0, 100, 200, 1000, 1100];
    expect(groupsIn(starts, -600, 150)).toEqual([0, 2]);
    expect(groupsIn(starts, 300, 900)).toEqual([2, 3]);
    expect(groupsIn(starts, 5000, 6000)).toEqual([3, 4]);
    expect(groupsIn([0], 0, 100)).toEqual([0, 0]);
  });
});
