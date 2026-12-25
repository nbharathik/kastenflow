// Where a page was left is known after a restart of the window too.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetWorked, worked, workedOn } from "../worked";
import { followLeft, leave, leftAt, startAgain, startAnew } from "./left-at";
import type { PageSession } from "./page-session";

const record = vi.hoisted(() => ({ of: "one", saved: new Map<string, Record<string, unknown>>() }));
vi.mock("../vault-window", async (all) => ({
  ...(await all<object>()),
  openRecord: () => record.of,
  kept: () => record.saved.get(record.of),
  keep: (patch: Record<string, unknown>) => void record.saved.set(record.of, JSON.parse(JSON.stringify({ ...record.saved.get(record.of), ...patch })) as Record<string, unknown>),
}));

const page = (path: string) => ({ path }) as PageSession;
const view = { scroll: 120.4, into: 7, caret: 33, focused: true, heading: "Methods", line: "The last words" };

beforeEach(() => {
  record.of = "one";
  record.saved.clear();
  localStorage.clear();
  forgetWorked();
  startAgain();
});

describe("where a page was left", () => {
  it("is known after a restart, for its tab only, and not once it was opened anew", () => {
    leave(page("library/a.md"), "t1", view);
    startAgain();
    expect(leftAt("t1", "library/a.md")).toEqual({ scroll: 120, into: 7, caret: 33, focused: false });
    expect(leftAt("t2", "library/a.md")).toBeNull();
    startAnew("t1", "library/a.md");
    startAgain();
    expect(leftAt("t1", "library/a.md")).toBeNull();
  });

  it("follows a page that moved, over a restart too", () => {
    leave(page("library/a.md"), "t1", view);
    followLeft(new Map([["library/a.md", "projects/x/a.md"]]));
    startAgain();
    expect(leftAt("t1", "projects/x/a.md")?.caret).toBe(33);
    expect(leftAt("t1", "library/a.md")).toBeNull();
  });

  it("belongs to one vault", () => {
    leave(page("library/a.md"), "t1", view);
    startAgain();
    record.of = "two";
    expect(leftAt("t1", "library/a.md")).toBeNull();
  });

  it("is noted with what was worked on, with its heading and line", () => {
    workedOn("library/a.md", "wrote");
    leave(page("library/a.md"), null, view);
    expect(worked()[0]!.place).toEqual({ caret: 33, scroll: 120.4, into: 7, heading: "Methods", line: "The last words" });
  });
});
