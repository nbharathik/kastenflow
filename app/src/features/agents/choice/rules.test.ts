import { describe, expect, it, vi } from "vitest";

import type { AgentNow, VaultClient } from "../../../lib/vault/types";
import { giveRule, ruleOf, type AgentRule } from "./rules";

type Kept = Pick<AgentNow, "client" | "access" | "ownMode">;
const agent = (access: AgentNow["access"], ownMode: AgentNow["ownMode"] = null): Kept => ({ client: "claude-code", access, ownMode });

describe("one agent's rule", () => {
  it("is read from the two things kept for its name", () => {
    expect(ruleOf(agent("on"))).toBe("all");
    expect(ruleOf(agent("on", "review"))).toBe("ask");
    expect(ruleOf(agent("paused", "review"))).toBe("paused");
    expect(ruleOf(agent("off"))).toBe("off");
  });

  const told = async (from: Kept, rule: AgentRule, fails?: string) => {
    const calls: string[] = [];
    const call = (name: string) =>
      vi.fn(async (_client: string, value: string | null) => {
        calls.push(`${name} ${value}`);
        if (name === fails) throw new Error("no");
      });
    const client = { setAgentAccess: call("access"), setAgentOwnMode: call("mode") } as unknown as VaultClient;
    await giveRule(client, from, rule).catch(() => {});
    return calls;
  };

  it("changes only what is different", async () => {
    expect(await told(agent("on"), "all")).toEqual([]);
    expect(await told(agent("on"), "off")).toEqual(["access off"]);
    expect(await told(agent("off"), "off")).toEqual([]);
    expect(await told(agent("on", "review"), "paused")).toEqual(["access paused"]);
  });

  it("lets it work again only as the last step, so that one that fails leaves it held back", async () => {
    expect(await told(agent("off"), "ask")).toEqual(["mode review", "access on"]);
    expect(await told(agent("paused", "review"), "all")).toEqual(["mode null", "access on"]);
    expect(await told(agent("off"), "ask", "mode")).toEqual(["mode review"]);
  });
});
