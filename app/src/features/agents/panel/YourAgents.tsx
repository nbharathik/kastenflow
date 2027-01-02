// The agents of this vault in the panel at the side, one row for each name,
// with what that one may do. The one the panel was opened for stands first.

import { useMemo } from "react";

import type { AgentNow } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { PanelGroup } from "../../../ui/SidePanel";
import { clock } from "../../review/group";
import { useWorkspace } from "../../workspace/store";
import { RuleChoice } from "../choice/RuleChoice";
import { useAgentsNow, useAgentsWatch } from "../now";
import { AgentMark } from "../view/AgentRow";
import { doingWords, nameOf } from "../view/words";

/** One name an agent goes by, with all its sessions of today. */
interface Named {
  agent: AgentNow;
  /** The sessions a person trusts now. */
  trusted: { session: string; until: number }[];
}

/** An agent that is not at work and that nothing is set for. */
const asked = (client: string): AgentNow => ({
  key: `client:${client}`,
  client,
  via: "history",
  state: "idle",
  doing: null,
  session: null,
  started: 0,
  lastSeen: 0,
  project: null,
  mode: "balanced",
  ownMode: null,
  access: "on",
  trustedUntil: null,
  waiting: 0,
  changes: 0,
  pages: [],
  undone: false,
});

const keyOf = (client: string) => client.trim().toLowerCase();

/** One entry for each name, in the order given (those at work first), and `first` before them all. */
export function byName(agents: readonly AgentNow[], first: string | null, now = Date.now()): Named[] {
  const names = new Map<string, Named>();
  for (const agent of agents) {
    const key = keyOf(agent.client);
    const named = names.get(key) ?? { agent, trusted: [] };
    if (agent.session !== null && agent.trustedUntil !== null && agent.trustedUntil > now) named.trusted.push({ session: agent.session, until: agent.trustedUntil });
    names.set(key, named);
  }
  if (first === null) return [...names.values()];
  const wanted = names.get(keyOf(first)) ?? { agent: asked(first), trusted: [] };
  return [wanted, ...[...names.values()].filter((named) => named !== wanted)];
}

export function YourAgents({ first }: { first: string | null }) {
  useAgentsWatch();
  const now = useAgentsNow((s) => s.now);
  const notes = useWorkspace((s) => s.notes);
  const rows = useMemo(() => byName(now?.agents ?? [], first), [now, first]);
  return (
    <PanelGroup name="your-agents" title="Your agents" open={first !== null}>
      {rows.length === 0 ? (
        <p className="kasten-agent-panel-note">{now ? "No agent has worked here today. One that does is listed here, and can be given a rule of its own." : "Seeing who is at work…"}</p>
      ) : (
        <>
          <ul className="kasten-agent-panel-list">
            {rows.map(({ agent, trusted }) => (
              <li key={keyOf(agent.client)} className="kasten-agent-panel-row">
                <AgentMark agent={agent} />
                <div className="min-w-0 flex-1">
                  <p className="kasten-agent-panel-name" title={`It calls itself “${agent.client}”`}>
                    {nameOf(agent.client)}
                  </p>
                  <p className="kasten-agent-panel-doing">{doingWords(agent, notes)}</p>
                  <RuleChoice agent={agent} className="kasten-agent-panel-rule" />
                  {trusted.length > 0 && <Trusted name={nameOf(agent.client)} trusted={trusted} />}
                </div>
              </li>
            ))}
          </ul>
          <p className="kasten-agent-panel-note">These go by the name an agent gives itself. One that gives another name is not held back by them.</p>
        </>
      )}
    </PanelGroup>
  );
}

function Trusted({ name, trusted }: { name: string; trusted: Named["trusted"] }) {
  const until = Math.max(...trusted.map((one) => one.until));
  return (
    <p className="kasten-agent-panel-trust">
      <span>Trusted until {clock(until)}</span>
      <Button
        size="sm"
        aria-label={`Stop trusting ${name}`}
        onClick={() =>
          void useAgentsNow.getState().change(async (client) => {
            for (const { session } of trusted) await client.untrustSession(session);
          })
        }
      >
        Stop trusting
      </Button>
    </p>
  );
}
