import { memo, type CSSProperties } from "react";

import type { AgentNow, NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { ago, agoLong } from "../../home/when";
import { clientHue, count } from "../../review/words";
import { MODE_NAMES } from "../policy";
import { doingWords, iconOf, nameOf, projectWords } from "./words";

/** An agent's icon in its own colour, the same as on its badge in Review and History. */
export function AgentMark({ agent }: { agent: AgentNow }) {
  return (
    <span className="kasten-agent-mark" data-state={agent.access === "on" ? agent.state : "idle"} style={{ "--kr-hue": clientHue(agent.client) } as CSSProperties}>
      <Icon name={iconOf(agent)} className="size-4" />
    </span>
  );
}

/** `tick` is the minute it is drawn for, so that "2m" goes on being true. */
export const AgentRow = memo(function AgentRow({ agent, notes, tick }: { agent: AgentNow; notes: readonly NoteMeta[]; tick: number }) {
  const live = agent.state !== "idle";
  return (
    <Row
      id={agent.key}
      title={nameOf(agent.client)}
      mark={<AgentMark agent={agent} />}
      detail={doingWords(agent, notes)}
      facts={[
        ...(agent.project ? [<span key="project">{projectWords(agent.project)}</span>] : []),
        <span key="mode">{MODE_NAMES[agent.mode]}</span>,
        ...(agent.changes > 0 ? [<span key="changes">{count(agent.changes, "change")}</span>] : []),
        ...(agent.waiting > 0 ? [<span key="waiting" className="text-warning">{agent.waiting} waiting</span>] : []),
        agent.lastSeen > 0 ? (
          <time key="seen" dateTime={new Date(agent.lastSeen).toISOString()} title={live ? undefined : agoLong(agent.lastSeen)}>
            {live ? "now" : ago(agent.lastSeen, Math.max(tick, agent.lastSeen))}
          </time>
        ) : (
          <span key="seen">Not today</span>
        ),
      ]}
    />
  );
});
