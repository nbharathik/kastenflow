import { describe, expect, it } from "vitest";

import type { TagView } from "../../../lib/vault/types";
import { DUE, joined, missingFor, showing, START, STATUS, withDates } from "./shows";

const board: TagView = { name: "Board", type: "kanban", scope: "project", of: "tasks" };
const line: TagView = { name: "Timeline", type: "timeline", scope: "project", of: "tasks" };

describe("what a project's view needs", () => {
  it("is a status for a board, a start and a due day for a timeline, and nothing once they are there", () => {
    expect(missingFor(board, [])).toEqual([STATUS]);
    expect(missingFor(board, [{ key: "phase", type: "select", options: [] }])).toEqual([]);
    expect(missingFor(line, [STATUS])).toEqual([START, DUE]);
    expect(missingFor(line, [DUE])).toEqual([]);
    expect(missingFor({ ...board, type: "list" }, [])).toEqual([]);
    expect(missingFor({ ...board, type: "calendar" }, [])).toEqual([DUE]);
    // Pages may have a day under any name.
    expect(missingFor({ ...board, type: "calendar", of: "pages" }, [])).toEqual([]);
  });

  it("never stands beside a property of the same name", () => {
    const mine = { key: "Status", type: "text", options: [] };
    expect(joined([mine], [STATUS, DUE])).toEqual([mine, DUE]);
  });

  it("runs a timeline from Start to Due whatever order they are in, and leaves a choice alone", () => {
    expect(withDates(line, [DUE, START])).toMatchObject({ start: "start", end: "due" });
    expect(withDates(line, [DUE])).toMatchObject({ start: "due" });
    expect(withDates({ ...line, start: "due" }, [DUE, START]).end).toBeUndefined();
  });
});

describe("showing pages instead of tasks", () => {
  it("keeps what both have and drops what only one has", () => {
    const view: TagView = { ...board, group_by: "status", filter: [{ key: "priority", op: "is", value: "High" }, { key: "title", op: "contains", value: "a" }], sort: [{ key: "due", dir: "asc" }] };
    expect(showing(view, "pages")).toEqual({ name: "Board", type: "kanban", scope: "project", of: "pages", filter: [view.filter![1]], sort: [] });
    expect(showing(view, "tasks")).toBe(view);
  });
});
