// What one agent may do: the one choice for it, in the panel at the side and
// where the Agents view shows it.

import { useState } from "react";

import { say } from "../../../lib/say";
import type { AgentNow } from "../../../lib/vault/types";
import { useAgentsNow } from "../now";
import { nameOf } from "../view/words";
import { giveRule, ruleOf, RULES, SAID, type AgentRule } from "./rules";

export function RuleChoice({ agent, className = "" }: { agent: Pick<AgentNow, "client" | "access" | "ownMode">; className?: string }) {
  const [busy, setBusy] = useState(false);
  const name = nameOf(agent.client);
  const pick = async (rule: AgentRule) => {
    setBusy(true);
    const done = await useAgentsNow.getState().change((client) => giveRule(client, agent, rule));
    setBusy(false);
    if (done) say(SAID[rule](name));
  };
  return (
    <select className={`ui-field ${className}`} aria-label={`What ${name} may do`} disabled={busy} value={ruleOf(agent)} onChange={(event) => void pick(event.target.value as AgentRule)}>
      {RULES.map(({ rule, label }) => (
        <option key={rule} value={rule}>
          {label}
        </option>
      ))}
    </select>
  );
}
