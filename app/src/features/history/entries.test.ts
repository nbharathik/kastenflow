import { describe, expect, it } from "vitest";

import type { CommitInfo } from "../../lib/vault/types";
import { entriesOf, filterEntries, savesOf, stepFrom } from "./entries";
import { countOf, countText } from "./entry-words";

const NOON = new Date(2026, 11, 12, 12).getTime();
/** A commit `ago` minutes before noon. */
const commit = (id: string, ago: number, extra: Partial<CommitInfo> = {}): CommitInfo => ({ id, summary: "edit: Plan", message: "", author: "Ada", time: NOON - ago * 60_000, agent: false, session: null, op: null, approvedBy: null, undoes: null, ...extra });
const agent = (session: string) => ({ agent: true, author: "agent:claude-code", session });
const ids = (commits: CommitInfo[], options = {}) => entriesOf(commits, options).map((e) => e.versions.map((v) => v.id).join("+"));

describe("the entries of a history", () => {
  it("folds small saves close together by one author, and drops none", () => {
    const all = [commit("e", 0), commit("d", 5), commit("c", 14), commit("b", 30), commit("a", 31)];
    expect(ids(all)).toEqual(["e+d+c", "b+a"]);
    const [first, second] = entriesOf(all);
    expect([first!.before?.id, second!.before]).toEqual(["b", null]);
    expect(entriesOf(all, { more: true })[1]!.before).toBeUndefined();
    expect(savesOf(first!).map((e) => [e.version.id, e.before?.id])).toEqual([["e", "d"], ["d", "c"], ["c", "b"]]);
  });

  it("keeps its id while newer saves join it", () => {
    const older = [commit("b", 6), commit("a", 7)];
    expect(entriesOf([commit("c", 1), ...older])[0]!.id).toBe(entriesOf(older)[0]!.id);
  });

  it("does not fold away names, other sessions, restores, undos and creations", () => {
    const all = [
      commit("h", 0),
      commit("n", 1, { summary: "version: Sent", label: "Sent", labelAt: "g" }),
      commit("g", 1),
      commit("f", 2, { summary: "restore: Plan to 2026-09-24 10:14" }),
      commit("e", 3, agent("s2")),
      commit("d", 4, agent("s1")),
      commit("c", 5, { undoes: "x", summary: "undo: edit: Plan" }),
      commit("b", 6),
      commit("a", 7, { summary: "create: Plan" }),
    ];
    expect(ids(all)).toEqual(["h", "g", "f", "e", "d", "c", "b", "a"]);
  });

  it("puts a name on the version it is for: the one it says, or the page as it stood", () => {
    const all = [commit("n2", 0, { summary: "version: Second", label: "Second" }), commit("b", 1), commit("n1", 2, { summary: "version: First", label: "First", labelAt: "a" }), commit("m", 3, { summary: "version: Older name", label: "Older name", labelAt: "a" }), commit("a", 20)];
    expect(entriesOf(all).map((e) => [e.version.id, e.label])).toEqual([["b", "Second"], ["a", "First"]]);
    // Its version is among those not read yet: it shows with that one. When all are read, the name is not lost.
    const lone = [commit("n", 0, { summary: "version: Gone", label: "Gone", labelAt: "z" }), commit("a", 1)];
    expect(ids(lone, { more: true })).toEqual(["a"]);
    expect(ids(lone)).toEqual(["n", "a"]);
    // The preview keeps the name with the version itself.
    expect(entriesOf([commit("a", 0, { label: "Mine" })])[0]!.label).toBe("Mine");
  });

  it("takes the history of several pages, and says which", () => {
    const all = [commit("c", 0), commit("b", 1, { summary: "edit: Diary" }), commit("a", 2, { summary: "edit: Diary" })];
    expect(entriesOf(all, { pages: true }).map((e) => [e.page, e.versions.length])).toEqual([["Plan", 1], ["Diary", 2]]);
  });

  it("filters by who and by name, and steps through what is there", () => {
    const all = entriesOf([commit("d", 0), commit("c", 1), commit("b", 30, agent("s1")), commit("a", 60, { label: "Start" })]);
    expect(filterEntries(all, "me").map((e) => e.version.id)).toEqual(["d", "a"]);
    expect(filterEntries(all, "agents").map((e) => e.version.id)).toEqual(["b"]);
    expect(filterEntries(all, "named").map((e) => e.version.id)).toEqual(["a"]);
    expect(stepFrom(all, all[0]!, "older")!.version.id).toBe("b");
    expect(stepFrom(all, all[0]!, "newer")).toBeNull();
    const saves = savesOf(all[0]!);
    expect(stepFrom(all, saves[0]!, "older")!.id).toBe(saves[1]!.id);
    expect(stepFrom(all, saves[1]!, "older")!.version.id).toBe("b");
  });
});

describe("how much changed", () => {
  const page = (front: string, body: string) => `---\ntitle: A\n${front}---\n${body}`;
  it("counts the words of the text, not the top of the file", () => {
    expect(countText(countOf(page("", "One two three\n"), page("tags: [x]\n", "One two four five\n")))).toBe("+2 −1 words");
    expect(countText(countOf(page("", "Same\n"), page("tags: [x]\n", "Same\n")))).toBe("Properties");
    expect(countText(countOf(page("updated: 1\n", "Same\n"), page("updated: 2\n", "Same\n")))).toBeNull();
    expect(countText(countOf(null, page("", "Three new words\n")))).toBe("+3 words");
  });
});
