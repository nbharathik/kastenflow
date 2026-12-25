import { describe, expect, it } from "vitest";

import { dueOf, groupProjects, landing, neighbour, whenOf } from "./hub-groups";
import { NOW, old, photos, summary, taxes, TODAY, trip } from "./test-support";

describe("the groups of the list", () => {
  it("leave out what is empty, and keep a status of the person's own", () => {
    const own = summary("own", { status: "Other" });
    expect(groupProjects([own, taxes, photos], [], false).map((g) => g.name)).toEqual(["Active", "Done", "Another status"]);
    expect(groupProjects([old], [], true).map((g) => [g.name, g.items.length])).toEqual([["Archived", 1]]);
  });

  it("let a project change places in its own group, among those pinned like it", () => {
    const [a, b] = [summary("a"), summary("b")];
    const groups = groupProjects([a, trip, b], [], false);
    expect(neighbour(groups, new Set(), "a", 1)).toBe("b");
    expect(neighbour(groups, new Set(["a"]), "a", 1)).toBeNull();
    expect(neighbour(groups, new Set(), "trip", 1)).toBeNull();
  });
});

describe("where a dropped project lands", () => {
  it("is right before or after the one it was dropped beside", () => {
    expect(landing(["a", "b", "c"], 0, "c", true)).toBe(2);
    expect(landing(["a", "b", "c"], 0, "c", false)).toBe(1);
    expect(landing(["a", "b", "c"], 2, "a", false)).toBe(0);
  });
});

describe("the day of a row", () => {
  it("is when it is due, else its review, else its last change", () => {
    expect(dueOf({ due: "2026-10-02T09:00", end: "2026-11-01" })).toBe("2026-10-02");
    expect(dueOf({ due: "soon", end: "2026-11-01" })).toBe("2026-11-01");
    expect(dueOf(undefined)).toBeNull();
    expect(whenOf(photos, "2026-10-10", TODAY, NOW)).toMatchObject({ text: "due yesterday", tone: "danger" });
    expect(whenOf(photos, null, TODAY, NOW)).toMatchObject({ text: "review due", tone: "warning" });
    expect(whenOf(summary("a", { reviewAfter: "2026-10-12" }), null, TODAY, NOW).text).toBe("review tomorrow");
    expect(whenOf(summary("a"), null, TODAY, NOW).text).toBe("2 h ago");
  });

  it("does not call a finished project late", () => {
    expect(whenOf(taxes, "2026-10-10", TODAY, NOW).tone).toBeUndefined();
  });
});
