import { expect, it } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import type { TaskEntry } from "../../tasks/entries";
import { undated } from "./groups";

const entry = (name: string, where: string, more: Partial<TaskEntry> = {}) => ({ id: name, name, where, page: "Notes", path: "a.md", icon: "", due: null, at: null, status: "todo", done: false, row: null, note: null, ...more }) as TaskEntry;
const project = (folder: string, title: string) => ({ path: `projects/${folder}/_project.md`, project: folder, title, kind: "project", tags: [], props: {} }) as unknown as NoteMeta;

it("groups what is open and has no day: projects in their order, the journal, other pages", () => {
  const entries = [entry("a", "other"), entry("b", "journal"), entry("c", "project:two"), entry("d", "project:one"), entry("dated", "other", { due: "2026-12-28" }), entry("over", "other", { done: true }), entry("later", "other", { status: "someday" })];
  const projects = [project("one", "One"), project("two", "Two")];
  expect(undated(entries, projects).map((g) => [g.label, g.items.map((e) => e.name)])).toEqual([["One", ["d"]], ["Two", ["c"]], ["Journal", ["b"]], ["Other pages", ["a"]]]);
  expect(undated(entries, projects, "TWO").map((g) => g.label)).toEqual(["Two"]);
});
