import { describe, expect, it } from "vitest";

import type { NoteMeta, TagSchema } from "../../../lib/vault/types";
import type { ListedTask } from "../../dashboard/task-rows";
import { findItems, groupItems, lineItems, meaningOf, noteItem, readPrefs, taskKeys, TASKS_PREFS } from "./model";

const note = (path: string, props: Record<string, unknown>, tags = ["task"]): NoteMeta => ({ path, id: path, title: path, kind: "page", icon: null, cover: null, parent: null, project: "trip", tags, modified: 0, created: null, updated: null, excerpt: "", words: 0, props, locked: false });
const line = (text: string, over: Partial<ListedTask> = {}): ListedTask => ({ path: "projects/trip/_project.md", title: "Trip", icon: null, line: 0, done: false, text, due: null, ...over });
const schema: TagSchema = { name: "task", color: null, path: "tags/task.yaml", views: [], properties: [{ key: "state", type: "select", options: ["Backlog", "Open", "In progress", "Done"] }, { key: "deadline", type: "date", options: [] }] };
const HOME = { path: "projects/trip/_project.md", title: "Trip" };
const TODAY = "2026-10-05";

describe("a project's tasks", () => {
  it("reads a status however it is written", () => {
    expect(["Doing", "In progress", "done", "Later", "Cancelled", "Waiting", null].map(meaningOf)).toEqual(["doing", "doing", "done", "someday", "dropped", "todo", "todo"]);
  });

  it("writes the choices the task tag has, and only those", () => {
    expect(taskKeys(schema)).toEqual({ status: "state", words: { someday: "Backlog", todo: "Open", doing: "In progress", done: "Done" }, due: "deadline" });
    expect(taskKeys(null)).toEqual({ status: "status", words: { todo: "Todo", doing: "Doing", done: "Done" }, due: "due" });
  });

  const keys = taskKeys(null);
  const items = [noteItem(note("a", { status: "Doing", due: "2026-10-09" }), keys), noteItem(note("b", { status: "Done" }), keys), ...lineItems([line("Pack", { due: "2026-10-01" }), line("Pack"), line("Paid", { done: true, filed: false })])];

  it("lists task pages and to-do lines together, a line ticked just now in its old place", () => {
    const groups = groupItems(items, "status", TODAY, HOME);
    expect(groups.map((g) => [g.name, g.items.map((i) => i.title)])).toEqual([
      ["In progress", ["a"]],
      ["To do", ["Pack", "Pack", "Paid"]],
      ["Done", ["b"]],
    ]);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(groups.map((g) => g.add?.as)).toEqual(["page", "line", undefined]);
  });

  it("groups by day and by page, with a place for new ones even when empty", () => {
    expect(groupItems(items, "day", TODAY, HOME).map((g) => g.name)).toEqual(["Late", "Next 7 days", "No day", "Done"]);
    expect(groupItems(items, "page", TODAY, HOME).map((g) => g.name)).toEqual(["Trip", "Task pages", "Done"]);
    expect(groupItems([], "status", TODAY, HOME).map((g) => g.name)).toEqual(["To do"]);
  });

  it("finds by title, page and tag", () => {
    expect(findItems(items, "trip pack")).toHaveLength(2);
    expect(findItems(items, "TASK")).toHaveLength(2);
  });

  it("starts over from a setting it cannot read", () => {
    expect(readPrefs("{")).toEqual(TASKS_PREFS);
    expect(readPrefs('{"by":"moon","folded":[]}')).toEqual({ by: "status", folded: [] });
  });
});
