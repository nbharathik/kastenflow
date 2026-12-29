import { expect, it } from "vitest";

import { happenedPage, happenedTodo } from "./happened-fixture";
import type { ReviewGroup, ReviewRow, Source } from "./rows";
import { sendable } from "./sendable";

const row = (id: string, source: Source): ReviewRow => ({ id, title: id, icon: "", facts: [], opens: "", commit: null, source });
const DAY = "2026-10-05";
const open = happenedPage("library/kiln.md", "Kiln plan", DAY);
const hidden = happenedPage("library/diary.md", "Diary", DAY);
const agent = { client: "claude-code", paths: [], done: 0 } as unknown as Extract<Source, { is: "agent" }>["agent"];

const GROUPS: ReviewGroup[] = [
  { id: "written", name: "Written", rows: [row("a", { is: "page", page: open }), row("b", { is: "page", page: hidden })] },
  { id: "done", name: "Done", rows: [row("c", { is: "todo", todo: happenedTodo("Call the clinic", "library/diary.md", "Diary", DAY) })] },
  { id: "agents", name: "Agents", rows: [row("d", { is: "agent", agent, pages: [open, hidden] }), row("e", { is: "agent", agent, pages: [hidden] })] },
  { id: "inbox", name: "Inbox", rows: [row("f", { is: "inbox", count: 3 })] },
];

it("leaves out every row, to-do and agent's page that is hidden from AI", () => {
  const { groups, from } = sendable(GROUPS, new Set(["library/diary.md"]));
  expect(groups.map((g) => [g.id, g.rows.map((r) => r.id)])).toEqual([["written", ["a"]], ["agents", ["d"]], ["inbox", ["f"]]]);
  expect(JSON.stringify(groups)).not.toMatch(/diary|clinic/i);
  expect(from).toEqual([".kasten/config.yaml", "library/kiln.md"]);
});

it("names the project's own page, so that a hidden project's review is refused", () => {
  expect(sendable([], new Set(), "clinic").from).toEqual(["projects/clinic/_project.md"]);
});
