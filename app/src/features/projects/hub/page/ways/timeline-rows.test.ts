import { expect, test } from "vitest";

import type { DateItem } from "../../../../calendar/dates";
import type { NoteMeta } from "../../../../../lib/vault/types";
import { carry } from "../../../../tags/views/timeline/layout";
import { itemOf } from "../item";
import { projectNote, summary, NOW, TODAY } from "../../test-support";
import { datedOf, daysOf, gripOf, marksOf, rowOf, spanOf, targetOf, type Dated } from "./timeline-rows";

const none = new Map();
const parts = { steps: new Map(), recent: new Map() };
function row(props: Record<string, unknown>, pending = none, created: string | null = "2026-09-01") {
  const note = projectNote("a", "A", { props, created });
  return rowOf(itemOf(summary("a"), note, parts, TODAY, NOW), note, pending, TODAY);
}

test("a bar runs from the written start to the deadline, else from the day it was made to some way on", () => {
  expect(row({ start: "2026-09-10", due: "2026-11-01" })).toMatchObject({ start: "2026-09-10", end: "2026-11-01", ownStart: true, due: "2026-11-01", late: false });
  expect(row({})).toMatchObject({ start: "2026-09-01", end: "2026-11-01", ownStart: false, due: null });
  expect(row({ end: "2026-10-01" })).toMatchObject({ dueKey: "end", due: "2026-10-01", late: true });
  // Made here after its deadline: the bar is one day, not turned round.
  expect(row({ due: "2026-08-01" })).toMatchObject({ start: "2026-08-01", end: "2026-08-01" });
});

test("both days move together only where both are written, as one change", () => {
  const whole = row({ start: "2026-09-10", due: "2026-11-01" });
  const target = targetOf(whole, "move")!;
  expect(target.keys).toEqual(["start", "due"]);
  expect(daysOf(target, carry({ start: whole.start, end: whole.end }, gripOf(whole, "move"), 7))).toEqual(["2026-09-17", "2026-11-08"]);

  const made = row({ due: "2026-11-01" });
  expect(targetOf(made, "move")).toMatchObject({ keys: ["due"], days: ["2026-11-01"] });
  expect(gripOf(made, "move")).toBe("end");
  expect(targetOf(made, "start")).toMatchObject({ keys: ["start"] });
});

test("a project with no days at all takes a deadline by its end and does not move by its body", () => {
  const open = row({});
  expect(targetOf(open, "move")).toBeNull();
  const target = targetOf(open, "end")!;
  expect(daysOf(target, carry({ start: open.start, end: open.end }, "end", -3))).toEqual(["2026-10-29"]);
});

test("days on their way to the page show at once", () => {
  expect(row({ start: "2026-09-10", due: "2026-11-01" }, new Map([["a", ["2026-09-11", "2026-11-02"]]]))).toMatchObject({ start: "2026-09-11", due: "2026-11-02" });
  expect(row({}, new Map([["a#end", ["2026-12-24"]]]))).toMatchObject({ due: "2026-12-24", ownStart: false });
});

test("the grid does not grow without end for a very old project", () => {
  const span = spanOf([row({ start: "1999-01-01", due: "2026-11-01" })], new Map(), TODAY, "week");
  expect(span.from > "2025-01-01").toBe(true);
  expect(span.to > "2026-11-01").toBe(true);
});

test("marks are the open to-dos and dated pages; what is done, a task page and the project itself are not pages with a day", () => {
  const item = itemOf(summary("a"), null, parts, TODAY, NOW);
  const page = (path: string, over: Partial<NoteMeta>, key = "date") => ({ path, key, day: "2026-10-20", tag: null, note: projectNote("a", path, { path, kind: "page", ...over }) }) as DateItem;
  const step = { id: "s", title: "Write", due: "2026-10-12", path: "p.md", line: { line: 4 } } as never;
  const found = datedOf([{ ...item, steps: [step] }], [page("talk.md", {}, "start"), page("over.md", { props: { status: "Done" } }), page("task.md", { tags: ["task"] }), page("self.md", { kind: "project" })]);
  expect(found.get("a")!.map((d) => [d.title, d.what, d.line])).toEqual([["Write", null, 4], ["talk.md", "starts", undefined]]);
});

test("marks that would lie on each other are one", () => {
  const at = (day: string) => ({ id: day, day }) as Dated;
  const days = [at("2026-10-01"), at("2026-10-01"), at("2026-10-03"), at("2026-10-09")];
  expect(marksOf(days, "month").map((m) => m.things.length)).toEqual([2, 1, 1]);
  expect(marksOf(days, "quarter").map((m) => m.things.length)).toEqual([3, 1]);
});
