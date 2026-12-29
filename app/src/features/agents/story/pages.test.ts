import { beforeEach, expect, it } from "vitest";

import type { ChangedFile, CommitInfo, Proposal } from "../../../lib/vault/types";
import { MOST_CHANGES, MOST_VAULTS, readLooked, useLookedAt } from "./looked-at";
import { OTHER, storyPages } from "./pages";

const commit = (id: string, time: number, summary: string): CommitInfo => ({ id, summary, message: "", author: "agent:codex", time, agent: true, session: "S", op: null, approvedBy: null, undoes: null });
const file = (path: string, before: string | null, after: string | null): ChangedFile => ({ path, before, after });
const proposal = (id: string, path: string | null): Proposal => ({ id, created: new Date(50).toISOString(), session: "S", client: "codex", status: "pending", op: { kind: "edit" }, target: path ? { path, title: "Plan" } : null, reason: "", note: null, diff: "", before: null, after: null, decided: null, decidedBy: null });

beforeEach(() => localStorage.clear());

it("groups by page, the one worked on last first, and says when a change is shared", () => {
  const pages = storyPages(
    [
      { commit: commit("3", 30, "append: Plan"), files: [file("a.md", "1", "2")] },
      { commit: commit("2", 20, "tags: 2 notes"), files: [file("a.md", "0", "1"), file("b.md", "x", "y")] },
      { commit: commit("1", 10, "propose: edit Plan"), files: [file(".kasten/proposals/1.json", null, "{}")] },
      { commit: commit("0", 5, "edit: Gone"), files: null },
    ],
    [proposal("p", "b.md")],
  );
  expect(pages.map((p) => [p.path, p.changes.map((c) => [c.commit.id, c.others]), p.proposals.length])).toEqual([
    ["b.md", [["2", 1]], 1],
    ["a.md", [["3", 0], ["2", 1]], 0],
    [OTHER, [["0", 0]], 0],
  ]);
});

it("follows a page through a rename, with what was done to it before", () => {
  const [page, ...rest] = storyPages(
    [
      { commit: commit("2", 20, "rename: Old → New"), files: [file("old.md", "title: Old", null), file("new.md", null, "title: New")] },
      { commit: commit("1", 10, "edit: Old"), files: [file("old.md", "a", "b")] },
    ],
    [],
  );
  expect(rest).toEqual([]);
  expect(page).toMatchObject({ path: "new.md", name: "New" });
  expect(page!.changes.map((c) => c.file)).toEqual([file("new.md", "title: Old", "title: New"), file("old.md", "a", "b")]);
});

it("lists a diagram and its picture as one page", () => {
  const pages = storyPages([{ commit: commit("1", 10, "diagram: edit Flow"), files: [file("f.drawio", "a", "b"), file("f.drawio.svg", "a", "b")] }], []);
  expect(pages.map((p) => [p.path, p.changes[0]!.others])).toEqual([["f.drawio", 0]]);
});

it("remembers what was looked at per vault, in bounds, and drops what is not sound", () => {
  const { set } = useLookedAt.getState();
  set("One", ["a", "b"], true);
  set("One", ["a"], false);
  expect(readLooked(localStorage.getItem("kasten.agents.looked-at"))).toEqual({ One: ["b"] });
  set("One", Array.from({ length: MOST_CHANGES + 5 }, (_, i) => `k${i}`), true);
  expect(useLookedAt.getState().vaults.One).toHaveLength(MOST_CHANGES);
  for (let i = 0; i < MOST_VAULTS; i++) set(`v${i}`, ["x"], true);
  expect(Object.keys(useLookedAt.getState().vaults)).toHaveLength(MOST_VAULTS);
  expect(useLookedAt.getState().vaults.One).toBeUndefined();
  expect(readLooked("[1]")).toEqual({});
  expect(readLooked('{"v":["a",3],"w":4}')).toEqual({ v: ["a"] });
});
