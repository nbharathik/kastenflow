import { expect, test } from "vitest";

import type { ProjectSummary } from "../../../../lib/vault/project-types";
import type { NoteMeta, TaskRow } from "../../../../lib/vault/types";
import { taskKeys } from "../../tasks/model";
import { itemOf, needing, partsOf } from "./item";

const NOW = Date.parse("2026-05-20T10:00:00Z");
const TODAY = "2026-05-20";
const none = { open: 0, done: 0, overdue: 0 };
const summary = (folder: string, more: Partial<ProjectSummary> = {}): ProjectSummary =>
  ({ path: `projects/${folder}/_project.md`, folder, id: folder, title: folder, icon: null, summary: null, archived: false, status: "Active", health: null, nextAction: null, lastReview: null, reviewAfter: null, reviewDue: false, tasks: none, checklist: none, latest: { modified: NOW, path: "", title: "", kind: "page" }, lastUpdate: null, notes: 1, boards: 0, decks: 0, diagrams: 0, ...more }) as ProjectSummary;
const note = (path: string, more: Partial<NoteMeta> = {}): NoteMeta =>
  ({ path, id: path, title: path.split("/").pop()!, kind: "page", icon: null, cover: null, parent: null, project: path.split("/")[1]!, tags: [], modified: NOW, created: null, updated: null, excerpt: "", words: 1, props: {}, locked: false, ...more }) as NoteMeta;
const line = (folder: string, n: number, text: string, due: string | null = null, done = false) => ({ path: `projects/${folder}/plan.md`, title: "Plan", line: n, text, due, done }) as unknown as TaskRow;
const keys = taskKeys(null);

test("the next step is the soonest open to-do, then the first as it stands", () => {
  const parts = partsOf([], [line("a", 1, "First"), line("a", 2, "Dated", "2026-06-01"), line("a", 3, "Ticked", "2026-05-01", true)], [], keys);
  const item = itemOf(summary("a"), null, parts, TODAY, NOW);
  expect(item.steps.map((s) => s.title)).toEqual(["Dated", "First"]);
  expect(item.next?.title).toBe("Dated");
});

test("the step a person picked goes first, until it is done", () => {
  const task = note("projects/a/write.md", { tags: ["task"], title: "Write" });
  const picked = { id: "w", path: task.path, title: "Write", done: false };
  const parts = partsOf([task], [line("a", 1, "Dated", "2026-05-21")], [], keys);
  expect(itemOf(summary("a", { nextAction: picked }), null, parts, TODAY, NOW).next?.title).toBe("Write");
  expect(itemOf(summary("a", { nextAction: { ...picked, done: true } }), null, parts, TODAY, NOW).next?.title).toBe("Dated");
});

test("a project needs a look for one reason, the most pressing one, and only while it is active", () => {
  const parts = partsOf([], [line("b", 1, "Step"), line("e", 1, "Step"), line("f", 1, "Late", "2026-05-01")], [], keys);
  const due = (folder: string, day: string) => note(`projects/${folder}/_project.md`, { kind: "project", props: { due: day } });
  const old = { modified: NOW - 20 * 86_400_000, path: "", title: "", kind: "page" };
  const items = [
    itemOf(summary("a"), null, parts, TODAY, NOW),
    itemOf(summary("b"), due("b", "2026-05-23"), parts, TODAY, NOW),
    itemOf(summary("c"), due("c", "2026-05-18"), parts, TODAY, NOW),
    itemOf(summary("d", { status: "Paused" }), due("d", "2026-05-18"), parts, TODAY, NOW),
    itemOf(summary("e", { latest: old }), null, parts, TODAY, NOW),
    itemOf(summary("f"), null, parts, TODAY, NOW),
  ];
  expect(needing(items).map((i) => [i.folder, i.need!.text])).toEqual([
    ["c", "Deadline passed 2 days ago"],
    ["b", "Due in 3 days"],
    ["f", "1 to-do is overdue"],
    ["a", "No next step"],
    ["e", "Quiet for 20 days"],
  ]);
});
