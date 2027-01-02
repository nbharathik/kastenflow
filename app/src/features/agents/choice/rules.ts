// What one agent may do, as one choice. The core keeps two things for the name
// an agent gives itself: whether it may work (on, paused, off), and whether
// every change of its own waits. It can be held back further than all agents
// are, and never be given more room than they have.

import type { AgentNow, VaultClient } from "../../../lib/vault/types";

export type AgentRule = "all" | "ask" | "paused" | "off";

export const RULES: readonly { rule: AgentRule; label: string }[] = [
  { rule: "all", label: "Same as all agents" },
  { rule: "ask", label: "Always ask first" },
  { rule: "paused", label: "Paused: it only reads" },
  { rule: "off", label: "Turned off" },
];

type Held = Pick<AgentNow, "client" | "access" | "ownMode">;

export const ruleOf = ({ access, ownMode }: Pick<Held, "access" | "ownMode">): AgentRule => (access !== "on" ? access : ownMode === "review" ? "ask" : "all");

/** Gives `agent` the rule. Of two steps, the one that lets it work again is the last, so that one that fails leaves it held back. */
export async function giveRule(client: VaultClient, agent: Held, rule: AgentRule): Promise<void> {
  if (rule === "paused" || rule === "off") {
    if (agent.access !== rule) await client.setAgentAccess(agent.client, rule);
    return;
  }
  const own = rule === "ask" ? "review" : null;
  if (agent.ownMode !== own) await client.setAgentOwnMode(agent.client, own);
  if (agent.access !== "on") await client.setAgentAccess(agent.client, "on");
}

/** What is said to who cannot see the choice. */
export const SAID: Record<AgentRule, (name: string) => string> = {
  all: (name) => `${name} may do what all agents may.`,
  ask: (name) => `Every change ${name} makes waits for you.`,
  paused: (name) => `${name} is paused. It can read, and its changes are refused.`,
  off: (name) => `${name} is turned off.`,
};
