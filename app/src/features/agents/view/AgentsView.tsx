// Agents: who is at work in the vault now and who was today, what each does,
// and one of them opened to see its work, hold it back or undo it.

import "../../review/review.css";
import "./agents.css";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useInterval } from "../../../lib/use-interval";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { EmptyState, ErrorState } from "../../../ui/States";
import { ViewFrame } from "../../../ui/ViewFrame";
import { Wait } from "../../../ui/Wait";
import { useListKeys } from "../../../ui/useListKeys";
import { WaitingLater } from "../../automations/WaitingLater";
import { noteName } from "../../home/agents-today";
import { showSession } from "../../review/session-request";
import { usePendingCount } from "../../review/store";
import { usePlaceState } from "../../workspace/place-state";
import { howFromView, useWorkspace } from "../../workspace/store";
import { useAgentsNow, useAgentsWatch } from "../now";
import { useAgentRequests } from "../show";
import { AgentDetail } from "./AgentDetail";
import { AgentRow } from "./AgentRow";
import { VaultMode } from "./VaultMode";
import { findOpen, groupsOf, nameOf, standing, togetherWords, waitingWords } from "./words";

const ConnectDialog = lazy(() => import("./ConnectDialog").then((m) => ({ default: m.ConnectDialog })));

/** The row that is open; asked for by its session alone, it has no key yet. */
type Open = { key: string | null; session: string | null } | null;

const TICK_MS = 30_000;

export default function AgentsView() {
  useAgentsWatch();
  const now = useAgentsNow((s) => s.now);
  const error = useAgentsNow((s) => s.error);
  const notes = useWorkspace((s) => s.notes);
  const waiting = usePendingCount();
  const [open, setOpen] = usePlaceState<Open>("open", null);
  const [connecting, setConnecting] = useState(false);
  const [tick, setTick] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null);
  useInterval(() => setTick(Date.now()), TICK_MS);

  useAgentRequests((session) => setOpen({ key: null, session }));

  const agents = useMemo(() => now?.agents ?? [], [now]);
  const groups = useMemo(() => groupsOf(agents), [agents]);
  const rows = useMemo(() => groups.map((g) => ({ id: `group:${g.id}`, items: g.agents.map((a) => a.key) })), [groups]);
  const shown = findOpen(agents, open);
  const show = (key: string | null) => {
    const agent = agents.find((a) => a.key === key);
    setOpen(agent ? { key: agent.key, session: agent.session } : null);
  };
  const keys = useListKeys({
    rows,
    main: true,
    peek: shown?.key ?? null,
    onOpen: show,
    onPeek: show,
    textOf: (key) => nameOf(agents.find((a) => a.key === key)?.client ?? ""),
  });

  // In a narrow pane the open agent stands in the list's place, so the focus goes with it, and back.
  const key = shown?.key ?? null;
  const was = useRef(key);
  useEffect(() => {
    if (was.current === key) return;
    was.current = key;
    const el = box.current;
    if (!el) return;
    const back = el.querySelector<HTMLElement>(".kasten-agent-back button");
    if (key !== null && back?.checkVisibility?.()) back.focus({ preventScroll: true });
    else if (key === null) el.querySelector<HTMLElement>(".ui-list")?.focus({ preventScroll: true });
  }, [key]);

  const connect = useCallback(() => setConnecting(true), []);
  const actions = useMemo(() => [{ id: "connect", label: "Connect an agent", icon: "plug" as const, text: true, onSelect: connect }], [connect]);
  const go = useWorkspace.getState();

  return (
    <ViewFrame title="Agents" actions={actions}>
      {!now && error ? (
        <ErrorState title="Who is at work could not be read" message={error} onRetry={() => void useAgentsNow.getState().refresh()} />
      ) : !now ? (
        <Wait view label="Seeing who is at work" />
      ) : (
        <div ref={box} className="kasten-agents" data-open={shown ? "" : undefined}>
          <div className="kasten-agents-top">
            <p className="kasten-agents-standing">
              <span>{standing(agents)}</span>
              {waiting > 0 && (
                <>
                  {" "}
                  <button type="button" className="kasten-agents-link" onClick={() => go.go({ view: "review" })}>
                    {waitingWords(waiting)}
                  </button>
                </>
              )}
            </p>
            <VaultMode />
          </div>
          <WaitingLater />
          {now.together.map((each) => (
            <p key={each.path} className="kasten-agents-together">
              {togetherWords(each)}{" "}
              <button type="button" className="kasten-agents-link" onClick={(event) => go.openPath(each.path, howFromView(event))}>
                {noteName(each.path, notes)}
              </button>
            </p>
          ))}
          {error && (
            <p role="alert" className="kasten-agents-together">
              This may be out of date: {error}
            </p>
          )}
          {open && !shown && (
            <p className="kasten-agents-together">
              That agent did nothing today.{" "}
              {open.session && (
                <button type="button" className="kasten-agents-link" onClick={() => showSession(open.session!)}>
                  See its work in History
                </button>
              )}
            </p>
          )}
          {agents.length === 0 ? (
            <EmptyState icon="agent" title="No agent has worked here today" text="Claude Code, Codex and others can read this vault and work in it, as far as you let them." action={{ main: true, label: "Connect an agent", run: connect }} />
          ) : (
            <div className="kasten-agents-body">
              <RowList label="Agents" keys={keys} className="kasten-agents-list">
                {groups.map((group) => (
                  <RowGroup key={group.id} id={`group:${group.id}`} name={group.name}>
                    {group.agents.map((agent) => (
                      <AgentRow key={agent.key} agent={agent} notes={notes} tick={tick} />
                    ))}
                  </RowGroup>
                ))}
              </RowList>
              {shown && <AgentDetail key={shown.key} agent={shown} onClose={() => setOpen(null)} />}
            </div>
          )}
        </div>
      )}
      {connecting && (
        <Suspense fallback={null}>
          <ConnectDialog onClose={() => setConnecting(false)} />
        </Suspense>
      )}
    </ViewFrame>
  );
}
