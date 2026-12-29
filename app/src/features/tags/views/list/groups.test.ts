import { describe, expect, it } from "vitest";

import type { NoteMeta, TagSchema } from "../../../../lib/vault/types";
import { listSpec, valueToMove } from "./groups";

const schema: TagSchema = { name: "task", color: null, path: "tags/task.yaml", views: [], properties: [{ key: "due", type: "date", options: [] }] };
const byMonth = listSpec({ name: "Rows", type: "list", group_by: "due" }, schema)!;
const due = (value: unknown) => ({ path: "library/a.md", props: { due: value } }) as unknown as NoteMeta;

describe("a page dragged into another month", () => {
  it("keeps its day and its time", () => {
    expect(valueToMove(due("2026-10-02"), byMonth, "2026-12", schema)).toBe("2026-12-02");
    expect(valueToMove(due("2026-10-02T09:30"), byMonth, "2027-01", schema)).toBe("2027-01-02T09:30");
  });

  it("takes the last day of a month that is shorter", () => {
    expect(valueToMove(due("2026-10-31"), byMonth, "2027-02", schema)).toBe("2027-02-28");
    expect(valueToMove(due("2026-10-31"), byMonth, "2028-02", schema)).toBe("2028-02-29");
  });

  it("starts on the first when it had no day, and loses it where there is none", () => {
    expect(valueToMove(due(undefined), byMonth, "2031-04", schema)).toBe("2031-04-01");
    expect(valueToMove(due("2026-10-31"), byMonth, null, schema)).toBeNull();
  });

  it("cannot be given the day it was made", () => {
    const made = listSpec({ name: "Rows", type: "list", group_by: "created" }, schema)!;
    expect(valueToMove(due("2026-10-31"), made, "2027-02", schema)).toBeUndefined();
  });
});
