// One agent: what a person can do about it, and its work of today as a story.

import { lazy, Suspense, useId, useState } from "react";

import { say } from "../../../lib/say";
import type { AgentAccess, AgentNow } from "../../../lib/vault/types";
import { Button, IconButton } from "../../../ui/Button";
import { Segmented } from "../../../ui/Segmented";
import { ViewBoundary } from "../../../ui/ViewBoundary";
import { Wait } from "../../../ui/Wait";
import { sessionSpan } from "../../review/group";
import { useWorkspace } from "../../workspace/store";
import { useAgentsNow } from "../now";
import { MODE_NAMES, untilWords } from "../policy";
import { AgentMark } from "./AgentRow";
import { openChatOf } from "./open-chat";
import { doingWords, isAutomation, nameOf, projectWords, viaWords } from "./words";

const SessionStory = lazy(() => import("../story/SessionStory").then((m) => ({ default: m.SessionStory })));

const FOLLOW = "follow";

export function AgentDetail({ agent, onClose }: { agent: AgentNow; onClose(): void }) {
  const notes = useWorkspace((s) => s.notes);
  const change = useAgentsNow((s) => s.change);
  const [busy, setBusy] = useState(false);
  const title = useId();
  const name = nameOf(agent.client);

  const run = async (what: Parameters<typeof change>[0], said: string) => {
    setBusy(true);
    const done = await change(what);
    setBusy(false);
    // What changed is seen in the row and here; it only needs saying to who cannot see it.
    if (done) say(said);
  };
  const access = (next: AgentAccess, said: string) => void run((client) => client.setAgentAccess(agent.client, next), said);

  const trusted = agent.trustedUntil !== null && agent.trustedUntil > Date.now() ? agent.trustedUntil : null;
  const facts = [viaWords(agent), ...(agent.project ? [projectWords(agent.project)] : []), MODE_NAMES[agent.mode], ...(agent.session ? [sessionSpan(agent.started, agent.lastSeen)] : [])];

  return (
    <section className="kasten-agent-detail" aria-labelledby={title}>
      <header className="kasten-agent-head">
        <span className="kasten-agent-back">
          <IconButton icon="back" label="Back to all agents" onClick={onClose} />
        </span>
        <AgentMark agent={agent} />
        <div className="min-w-0 flex-1">
          <h2 id={title} className="kasten-agent-name" title={`It calls itself “${agent.client}”`}>
            {name}
          </h2>
          <p className="kasten-agent-doing">{doingWords(agent, notes)}</p>
        </div>
        <span className="kasten-agent-shut">
          <IconButton icon="close" label={`Close ${name}`} onClick={onClose} />
        </span>
      </header>
      <p className="kasten-agent-facts">{facts.join(" · ")}</p>

      <div className="kasten-agent-controls" role="group" aria-label={`What ${name} may do`}>
        {agent.access === "on" && (
          <Button size="sm" disabled={busy} onClick={() => access("paused", `${name} is paused. It can read, and its changes are refused.`)}>
            Pause
          </Button>
        )}
        {agent.access === "paused" && (
          <Button size="sm" tone="primary" disabled={busy} onClick={() => access("on", `${name} may work again.`)}>
            Resume
          </Button>
        )}
        {agent.access === "off" ? (
          <Button size="sm" tone="primary" disabled={busy} onClick={() => access("on", `${name} is on again.`)}>
            Turn on
          </Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => access("off", `${name} is turned off.`)}>
            Turn off
          </Button>
        )}
        {agent.access !== "off" && (
          <Segmented
            radio
            label={`How ${name} makes changes`}
            value={agent.ownMode ?? FOLLOW}
            choices={[
              { value: FOLLOW, label: "Follow the vault" },
              { value: "review", label: MODE_NAMES.review },
            ]}
            onChange={(next) => {
              const own = next === "review" ? next : null;
              void run((client) => client.setAgentOwnMode(agent.client, own), own ? `Every change ${name} makes waits for you.` : `${name} follows the vault's mode.`);
            }}
          />
        )}
        {agent.via === "app" && !isAutomation(agent.client) && (
          <Button size="sm" icon="chat" onClick={() => openChatOf(agent.session)}>
            Open chat
          </Button>
        )}
      </div>
      {trusted !== null && agent.session !== null && (
        <p className="kasten-agent-trust">
          <span>Trusted {untilWords(new Date(trusted).toISOString(), Date.now())}: its changes go in without asking.</span>
          <Button size="sm" disabled={busy} onClick={() => void run((client) => client.untrustSession(agent.session!), `${name} is no longer trusted. Its changes follow the vault's mode.`)}>
            Stop trusting
          </Button>
        </p>
      )}
      <p className="kasten-agent-note">
        These go by the name an agent gives itself, here “{agent.client}”. One that gives another name is not held back by them.
      </p>

      {agent.waiting > 0 && (
        <p className="kasten-agent-trust">
          <span>
            {agent.waiting === 1 ? "1 change waits" : `${agent.waiting} changes wait`} for you.
          </span>
          <Button size="sm" icon="review" onClick={() => useWorkspace.getState().go({ view: "review" })}>
            Review
          </Button>
        </p>
      )}
      {agent.session === null ? (
        <p className="kasten-agent-none">It has changed nothing today.</p>
      ) : (
        <ViewBoundary place={`agent:${agent.session}`}>
          <Suspense fallback={<Wait label="Reading what it did" />}>
            <SessionStory key={agent.session} session={agent.session} client={agent.client} onChanged={() => void useAgentsNow.getState().refresh()} />
          </Suspense>
        </ViewBoundary>
      )}
    </section>
  );
}
