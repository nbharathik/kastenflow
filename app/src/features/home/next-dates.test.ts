import { describe, expect, it } from "vitest";

import type { TaskRow } from "../../lib/vault/types";
import type { EventPart } from "../calendar/external/types";
import type { NoteMeta } from "../../lib/vault/types";
import { entriesOf } from "../tasks/entries";
import { dueCounts, nextDates } from "./next-dates";

const today = "2026-10-07";
let line = 0;
const todo = (text: string, due: string | null, over: Partial<TaskRow> = {}): TaskRow => ({ path: "library/plans.md", title: "Plans", icon: null, line: line++, done: false, text, due, at: null, ...over });
const part = (title: string, day: string, at: string | null = null, id = title): EventPart => ({ key: `${id}:${day}`, day, at, until: null, event: { calendar: "c", id, title } }) as unknown as EventPart;

const rows = [todo("Late", "2026-10-01"), todo("Now", today), todo("Now too", today), todo("Done", today, { done: true }), todo("Pattern", today, { path: "templates/a.md" }), todo("Dentist @2026-10-09 09:05", "2026-10-09", { at: "09:05" }), todo("Someday", null)];

describe("what is ahead", () => {
  it("counts the open to-dos of today and before", () => {
    expect(dueCounts(rows, [], today)).toEqual({ due: 2, overdue: 1 });
  });

  it("counts the pages that are tasks as the Tasks view does", () => {
    const page = (due: string, over: object = {}) => ({ path: `library/${due}.md`, title: due, kind: "page", tags: ["task"], props: { due, ...over }, icon: null }) as unknown as NoteMeta;
    const notes = [page(today), page("2000-01-01"), page("2000-01-02", { status: "Done" })];
    expect(dueCounts([], notes, today)).toEqual({ due: 1, overdue: 1 });
    // The very same lines.
    expect(entriesOf([], notes).filter((e) => !e.done && e.due !== null && e.due <= today)).toHaveLength(2);
  });

  it("lists events and to-dos after today by day and time, one that lasts several days once", () => {
    const parts = new Map([
      ["2026-10-09", [part("Trip", "2026-10-09"), part("Call", "2026-10-09", "10:00")]],
      ["2026-10-08", [part("Trip", "2026-10-08")]],
      [today, [part("Today's", today)]],
    ]);
    expect(nextDates(rows, parts, today).map((d) => [d.day, d.time, d.title])).toEqual([
      ["2026-10-08", null, "Trip"],
      ["2026-10-09", "09:05", "Dentist"],
      ["2026-10-09", "10:00", "Call"],
    ]);
  });
});
