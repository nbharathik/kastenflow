import { describe, expect, it } from "vitest";

import { someAgent } from "./test-agent";
import { doingWords, findOpen, groupsOf, iconOf, nameOf, standing, togetherWords, waitingWords } from "./words";

const working = someAgent({ key: "w", state: "working", doing: { words: "Changing “Plan”", path: "library/plan.md", at: 1 } });

describe("the Agents view in words", () => {
  it("names agents as a person reads them", () => {
    expect(["claude-code", "kasten-chat", "codex-mcp-client", "routine: conference tracking"].map(nameOf)).toEqual(["Claude Code", "Chat", "Codex", "Conference tracking"]);
  });

  it("says how things stand", () => {
    expect(standing([])).toBe("No agent is at work.");
    expect(standing([working])).toBe("One agent is working.");
    expect(standing([working, { ...working, key: "x" }, someAgent({})])).toBe("Two agents are working.");
    expect(standing([someAgent({})])).toBe("One agent is connected, and nothing is being changed.");
    expect(standing([{ ...working, access: "off" }])).toBe("No agent is at work.");
    expect([0, 1, 3].map(waitingWords)).toEqual(["", "1 change waits for you", "3 changes wait for you"]);
  });

  it("says what an agent does, and first of all when it is held back", () => {
    expect(doingWords(working, [])).toBe("Changing “Plan”");
    expect(doingWords({ ...working, access: "off" }, [])).toBe("Turned off");
    expect(doingWords({ ...working, access: "paused" }, [])).toBe("Paused, changing “Plan”");
    expect(doingWords(someAgent({ state: "idle", pages: ["library/plan.md"] }), [{ path: "library/plan.md", title: "The plan" }])).toBe("Worked on The plan");
    expect(doingWords(someAgent({ state: "idle", undone: true, pages: ["a.md"] }), [])).toBe("Its changes were undone");
  });

  it("groups by now and earlier, with automations on their own only when there are any", () => {
    const idle = someAgent({ key: "i", state: "idle" });
    const list = [idle, someAgent({ key: "c" }), working];
    expect(groupsOf(list).map((g) => [g.id, g.agents.map((a) => a.key)])).toEqual([
      ["now", ["w", "c"]],
      ["earlier", ["i"]],
    ]);
    const auto = someAgent({ key: "r", client: "routine: weekly tidy", state: "idle" });
    expect(groupsOf([auto, ...list]).map((g) => g.id)).toEqual(["now", "automations", "earlier"]);
    expect(iconOf(auto)).toBe("clock");
    expect(groupsOf([someAgent({ via: "history", state: "idle", access: "off" })]).map((g) => g.id)).toEqual(["held"]);
  });

  it("names who is on one page together, also two of one name", () => {
    expect(togetherWords({ path: "p.md", clients: ["claude-code", "codex"] })).toBe("Claude Code and Codex are both on");
    expect(togetherWords({ path: "p.md", clients: ["codex", "codex"] })).toBe("2 agents named Codex are on");
  });

  it("finds the open agent again by its session when its key is new", () => {
    expect(findOpen([someAgent({ key: "new" })], { key: "old", session: "S1" })?.key).toBe("new");
    expect(findOpen([someAgent({ session: null })], { key: null, session: null })).toBeNull();
  });
});
